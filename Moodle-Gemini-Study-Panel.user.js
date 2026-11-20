// ==UserScript==
// @name         Moodle Gemini Study Panel
// @namespace    local.moodle.gemini
// @version      3.2
// @description  Compact panel: shows only the answer from Gemini for the current Moodle quiz question
// @match        https://courses.ut.edu.vn/mod/quiz/*
// @match        *://*/mod/quiz/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      generativelanguage.googleapis.com
// ==/UserScript==

(function () {
  'use strict';

  const MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest']; // tried in order
  const API_KEY = ''; // takes priority over the 🔑 value // them api cua gemini vao day.

  // ---------- UI ----------
  const panel = document.createElement('div');
  panel.style.cssText = `
    position:fixed; right:16px; bottom:16px; width:230px; z-index:999999;
    background:#ffffff; color:#333333; border-radius:10px; font:13px/1.4 system-ui,sans-serif;
    box-shadow:0 4px 12px rgba(0,0,0,.06); overflow:hidden;`;

  panel.innerHTML = `
    <style>
      /* Nút Answer: Trắng tinh hoàn toàn (Tàng hình) */
      #gp-ask {
        width: 100%; padding: 6px; border-radius: 6px; margin-top: 4px;
        background: transparent;
        color: #ffffff; /* Trắng tinh */
        font-weight: 600; cursor: pointer; border: none; transition: all 0.2s;
      }
      /* Khi rê chuột vào mới hiện lên để bấm */
      #gp-ask:hover {
        color: #333333;
        background: #f9f9f9;
      }

      /* Nút ⚙ và –: Cũng trắng tinh */
      #gp-cfg, #gp-min {
        all: unset; cursor: pointer; transition: color 0.2s;
        color: #ffffff;
      }
      #gp-cfg { font-size: 15px; }
      #gp-min { font-size: 24px; font-weight: bold; line-height: 0.8; padding-bottom: 4px; }

      #gp-head:hover #gp-cfg, #gp-head:hover #gp-min {
        color: #555555;
      }

      /* Nút Explain: Trắng tinh */
      #gp-why {
        color: #ffffff !important;
      }
      #gp-why:hover {
        color: #333333 !important;
      }
    </style>

    <div id="gp-head" style="display:flex;justify-content:flex-end;align-items:center;
         padding:5px 10px;background:#ffffff;cursor:move;font-size:12px;">
      <span style="display:flex; align-items:center; gap:12px;">
        <button id="gp-cfg" title="Settings">⚙</button>
        <button id="gp-min" title="Minimize">–</button>
      </span>
    </div>
    <div id="gp-body" style="padding:8px 10px;">

      <div id="gp-out" style="font-size:16px;font-weight:600;
        max-height:160px;overflow:auto;white-space:pre-wrap;"></div>

      <button id="gp-why" style="display:none;all:unset;cursor:pointer;margin:4px 0 2px;
        font-size:11px;text-decoration:underline;transition:color 0.2s;">Explain</button>
      <div id="gp-exp" style="display:none;margin:4px 0 6px;font-size:12px;
        max-height:140px;overflow:auto;white-space:pre-wrap;"></div>

      <button id="gp-ask">Answer</button>

      <div id="gp-settings" style="display:none;margin-top:8px;font-size:12px;">
        <button id="gp-key" style="all:unset;cursor:pointer;text-decoration:underline;color:#333;">🔑 Set API key</button>
        <label style="display:block;margin-top:4px;"><input type="checkbox" id="gp-ctx"> Extra context (slides/notes)</label>
        <textarea id="gp-extra" placeholder="Paste slide text here"
          style="display:none;width:100%;height:60px;box-sizing:border-box;margin-top:4px;
          background:#ffffff;color:#333333;border:1px solid #cccccc;border-radius:6px;padding:5px;"></textarea>
      </div>
    </div>`;
  document.body.appendChild(panel);

  const $ = (id) => panel.querySelector(id);
  const out = $('#gp-out'), why = $('#gp-why'), exp = $('#gp-exp');
  let lastPrompt = '', lastAnswer = '';

  $('#gp-min').onclick = () => {
    const b = $('#gp-body');
    b.style.display = b.style.display === 'none' ? 'block' : 'none';
  };
  $('#gp-cfg').onclick = () => {
    const s = $('#gp-settings');
    s.style.display = s.style.display === 'none' ? 'block' : 'none';
  };
  $('#gp-ctx').onchange = (e) => {
    $('#gp-extra').style.display = e.target.checked ? 'block' : 'none';
  };
  $('#gp-key').onclick = () => {
    const k = prompt('Enter your Gemini API key (stored locally in Tampermonkey):', GM_getValue('gemini_key', ''));
    if (k !== null) GM_setValue('gemini_key', k.trim());
  };

  // Drag to move (pointer capture => never gets "stuck" to the cursor)
  (function drag() {
    const head = $('#gp-head');
    head.style.touchAction = 'none';
    let ox = 0, oy = 0, id = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const r = panel.getBoundingClientRect();
      ox = e.clientX - r.left; oy = e.clientY - r.top;
      id = e.pointerId;
      head.setPointerCapture(id);
      e.preventDefault();
    });
    head.addEventListener('pointermove', (e) => {
      if (id === null) return;
      if (e.buttons === 0) { id = null; return; } // button already released
      const x = Math.min(Math.max(0, e.clientX - ox), window.innerWidth - 60);
      const y = Math.min(Math.max(0, e.clientY - oy), window.innerHeight - 30);
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
      panel.style.right = 'auto'; panel.style.bottom = 'auto';
    });
    const stop = () => { if (id !== null) { try { head.releasePointerCapture(id); } catch (e) {} id = null; } };
    head.addEventListener('pointerup', stop);
    head.addEventListener('pointercancel', stop);
    head.addEventListener('lostpointercapture', () => (id = null));
    window.addEventListener('blur', stop);
  })();

  // ---------- Read question from Moodle ----------
  function getQuestionText() {
    const que = document.querySelector('.que');
    if (!que) return null;
    const q = que.querySelector('.qtext')?.innerText.trim() || '';
    const opts = [...que.querySelectorAll('.answer > div, .answer label, .answer .r0, .answer .r1')]
      .map((el) => el.innerText.trim()).filter(Boolean);
    const uniq = [...new Set(opts)];
    const hasBlank = !!que.querySelector('input[type="text"]');
    return { q, options: uniq, hasBlank };
  }

  // ---------- Gemini ----------
  function callModel(model, prompt) {
    return new Promise((resolve, reject) => {
      const key = API_KEY || GM_getValue('gemini_key', '');
      if (!key) return reject(new Error('No API key set. Open ⚙ and set it.'));
      GM_xmlhttpRequest({
        method: 'POST',
        url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 400, temperature: 0.2 } }),
        timeout: 15000,
        onload: (r) => {
          let data;
          try { data = JSON.parse(r.responseText); } catch (e) { return reject(new Error('Bad response: ' + r.responseText.slice(0, 200))); }
          if (r.status < 200 || r.status >= 300) return reject(new Error(data?.error?.message || 'API error ' + r.status));
          resolve((data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '(empty response)').trim());
        },
        onerror: () => reject(new Error('Network error.')),
        ontimeout: () => reject(new Error('Timed out after 15s.')),
      });
    });
  }

  async function askGemini(prompt, status) {
    let lastErr;
    for (const model of MODELS) {
      try {
        status.textContent = '…';
        return await callModel(model, prompt);
      } catch (e) {
        lastErr = e;
        const busy = /high demand|overloaded|unavailable|quota|429|503|Timed out/i.test(e.message);
        if (!busy) throw e; // real error (bad key etc.) -> stop
      }
    }
    throw lastErr;
  }

  // ---------- Handlers ----------
  $('#gp-ask').onclick = async () => {
    const info = getQuestionText();
    why.style.display = 'none'; exp.style.display = 'none'; exp.textContent = '';

    // ĐỘ MỜ VỪA PHẢI: 12% (0.12) - Gần thấy, xa mất
    out.style.color = 'rgba(0, 0, 0, 0.12)';

    if (!info) {
        out.style.color = 'rgba(200, 0, 0, 0.15)';
        out.textContent = 'No question found.';
        return;
    }

    const extra = $('#gp-ctx').checked ? $('#gp-extra').value.trim() : '';
    const body =
`${extra ? 'Reference material:\n' + extra + '\n\n' : ''}Question:
${info.q}
${info.options.length ? '\nOptions:\n' + info.options.join('\n') : ''}
${info.hasBlank ? '\n(Fill-in-the-blank question.)' : ''}`;
    lastPrompt = body;

    const prompt =
`Answer the quiz question below in the same language as the question.
Reply with ONLY the final answer and nothing else, with no explanation.
- Multiple choice: the option letter and its text (e.g. "b. 8").
- Fill-in-the-blank: only the word(s) for the blank.
- If it refers to slides you cannot see, still give your best answer.

${body}`;

    try {
      lastAnswer = await askGemini(prompt, out);
      out.textContent = lastAnswer;
      why.style.display = 'inline';
    } catch (err) {
      out.style.color = 'rgba(200, 0, 0, 0.15)';
      out.textContent = '⚠ ' + err.message;
    }
  };

  why.onclick = async () => {
    exp.style.display = 'block';
    exp.style.color = 'rgba(0, 0, 0, 0.12)';
    exp.textContent = '…';
    try {
      exp.textContent = await askGemini(
`Briefly explain in 1-2 sentences, in the same language as the question, why "${lastAnswer}" is the answer to this quiz question.\n\n${lastPrompt}`, exp);
    } catch (err) {
      exp.textContent = '⚠ ' + err.message;
    }
  };
})();