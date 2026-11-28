// ==UserScript==
// @name         Moodle Gemini Study Panel
// @namespace    local.moodle.gemini
// @version      3.4
// @description  Universal AI study assistant with image, code and multi-subject support
// @match        https://courses.ut.edu.vn/mod/quiz/*
// @match        *://*/mod/quiz/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      generativelanguage.googleapis.com
// @connect      *
// ==/UserScript==

(function () {
  'use strict';

  // Keep original model order.
  const MODELS = [
    'gemini-flash-lite-latest',
    'gemini-flash-latest'
  ];

  const API_KEY = ''; // Optional: paste your Gemini API key here.

  const MAX_IMAGES = 8;
  const IMAGE_TIMEOUT = 10000;
  const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

  // ---------- UI ----------
  const panel = document.createElement('div');

  panel.style.cssText = `
    position:fixed; right:16px; bottom:16px; width:230px; z-index:999999;
    background:#ffffff; color:#333333; border-radius:10px;
    font:13px/1.4 system-ui,sans-serif;
    box-shadow:0 4px 12px rgba(0,0,0,.06); overflow:hidden;`;

  panel.innerHTML = `
    <style>
      #gp-ask {
        width:100%; padding:6px; border-radius:6px; margin-top:4px;
        background:transparent; color:#ffffff;
        font-weight:600; cursor:pointer; border:none;
        transition:all .2s;
      }
      #gp-ask:hover { color:#333333; background:#f9f9f9; }
      #gp-ask:disabled { cursor:wait; opacity:.5; }

      #gp-cfg,#gp-min {
        all:unset; cursor:pointer; transition:color .2s;
        color:#ffffff;
      }
      #gp-cfg { font-size:15px; }
      #gp-min {
        font-size:24px; font-weight:bold;
        line-height:.8; padding-bottom:4px;
      }
      #gp-head:hover #gp-cfg,
      #gp-head:hover #gp-min { color:#555555; }

      #gp-why { color:#ffffff !important; }
      #gp-why:hover { color:#333333 !important; }
    </style>

    <div id="gp-head" style="display:flex;justify-content:flex-end;align-items:center;
         padding:5px 10px;background:#ffffff;cursor:move;font-size:12px;">
      <span style="display:flex;align-items:center;gap:12px;">
        <button id="gp-cfg" title="Settings">⚙</button>
        <button id="gp-min" title="Minimize">–</button>
      </span>
    </div>

    <div id="gp-body" style="padding:8px 10px;">
      <div id="gp-out" style="font-size:16px;font-weight:600;
        max-height:160px;overflow:auto;white-space:pre-wrap;"></div>

      <button id="gp-why" style="display:none;all:unset;cursor:pointer;
        margin:4px 0 2px;font-size:11px;text-decoration:underline;
        transition:color .2s;">Explain</button>

      <div id="gp-exp" style="display:none;margin:4px 0 6px;
        font-size:12px;max-height:140px;overflow:auto;
        white-space:pre-wrap;"></div>

      <button id="gp-ask">Answer</button>

      <div id="gp-settings" style="display:none;margin-top:8px;font-size:12px;">
        <button id="gp-key" style="all:unset;cursor:pointer;
          text-decoration:underline;color:#333;">🔑 Set API key</button>

        <label style="display:block;margin-top:4px;">
          <input type="checkbox" id="gp-ctx"> Extra context (slides/notes)
        </label>

        <textarea id="gp-extra" placeholder="Paste slide text here"
          style="display:none;width:100%;height:60px;box-sizing:border-box;
          margin-top:4px;background:#ffffff;color:#333333;
          border:1px solid #cccccc;border-radius:6px;padding:5px;"></textarea>
      </div>
    </div>`;

  document.body.appendChild(panel);

  const $ = id => panel.querySelector(id);
  const out = $('#gp-out');
  const why = $('#gp-why');
  const exp = $('#gp-exp');
  const askButton = $('#gp-ask');

  let lastPrompt = '';
  let lastAnswer = '';
  let lastImageParts = [];
  let busy = false;

  // ---------- UI HANDLERS ----------
  $('#gp-min').onclick = () => {
    const body = $('#gp-body');
    body.style.display =
      body.style.display === 'none' ? 'block' : 'none';
  };

  $('#gp-cfg').onclick = () => {
    const settings = $('#gp-settings');
    settings.style.display =
      settings.style.display === 'none' ? 'block' : 'none';
  };

  $('#gp-ctx').onchange = event => {
    $('#gp-extra').style.display =
      event.target.checked ? 'block' : 'none';
  };

  $('#gp-key').onclick = () => {
    const key = prompt(
      'Enter your Gemini API key (stored locally in Tampermonkey):',
      GM_getValue('gemini_key', '')
    );

    if (key !== null) GM_setValue('gemini_key', key.trim());
  };

  // ---------- DRAG ----------
  (function drag() {
    const head = $('#gp-head');
    head.style.touchAction = 'none';

    let ox = 0;
    let oy = 0;
    let pointerId = null;

    head.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button')) return;

      const rect = panel.getBoundingClientRect();
      ox = event.clientX - rect.left;
      oy = event.clientY - rect.top;
      pointerId = event.pointerId;

      head.setPointerCapture(pointerId);
      event.preventDefault();
    });

    head.addEventListener('pointermove', event => {
      if (pointerId === null) return;

      if (event.buttons === 0) {
        pointerId = null;
        return;
      }

      const x = Math.min(
        Math.max(0, event.clientX - ox),
        window.innerWidth - 60
      );

      const y = Math.min(
        Math.max(0, event.clientY - oy),
        window.innerHeight - 30
      );

      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    });

    const stop = () => {
      if (pointerId !== null) {
        try { head.releasePointerCapture(pointerId); } catch (_) {}
        pointerId = null;
      }
    };

    head.addEventListener('pointerup', stop);
    head.addEventListener('pointercancel', stop);
    head.addEventListener('lostpointercapture', () => {
      pointerId = null;
    });
    window.addEventListener('blur', stop);
  })();

  // ---------- TEXT EXTRACTION ----------
  function cleanText(element) {
    if (!element) return '';

    const clone = element.cloneNode(true);

    clone.querySelectorAll(
      'input,button,script,style,svg,.accesshide,.sr-only'
    ).forEach(node => node.remove());

    return normalizeText(clone.innerText || clone.textContent || '');
  }

  function normalizeText(text) {
    return String(text)
      .replace(/\u00a0/g, ' ')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // ---------- OPTION EXTRACTION ----------
  function extractOptions(question) {
    const answerArea = question.querySelector('.answer');
    if (!answerArea) return [];

    const inputs = [
      ...answerArea.querySelectorAll(
        'input[type="radio"],input[type="checkbox"]'
      )
    ];

    const options = [];
    const seen = new Set();

    inputs.forEach((input, index) => {
      let row = input.closest('.r0,.r1,.answer div');

      if (!row) row = input.parentElement;

      let label = null;

      if (input.id) {
        label = [...answerArea.querySelectorAll('label')]
          .find(item => item.htmlFor === input.id);
      }

      if (!label) {
        label = input.closest('label') ||
          row?.querySelector('label');
      }

      const source = label || row || input.parentElement;
      if (!source) return;

      let text = cleanText(source);
      if (!text) return;

      let letter = '';

      const numberElement = source.querySelector('.answernumber');

      if (numberElement) {
        const match = cleanText(numberElement)
          .match(/[A-Za-z0-9]+/);

        if (match) letter = match[0].toUpperCase();
      }

      if (!letter) {
        const match = text.match(/^\s*([A-Za-z])\s*[\.\):]/);
        if (match) letter = match[1].toUpperCase();
      }

      if (!letter) {
        letter = String.fromCharCode(65 + index);
      }

      text = text
        .replace(/^\s*[A-Za-z]\s*[\.\):]\s*/, '')
        .trim();

      const key = letter + ':' + text;
      if (!text || seen.has(key)) return;

      seen.add(key);

      options.push({
        label: letter,
        text,
        type: input.type
      });
    });

    return options;
  }

  // ---------- CODE EXTRACTION ----------
  function extractCode(question) {
    const blocks = [...question.querySelectorAll(
      '.qtext pre,.qtext code,.answer pre,.answer code'
    )];

    const result = [];
    const seen = new Set();

    blocks.forEach(block => {
      // Avoid duplicate nested <code> inside <pre>.
      if (block.closest('pre') && block.tagName.toLowerCase() === 'code') {
        return;
      }

      const text = block.innerText || block.textContent || '';
      const cleaned = text.replace(/\r/g, '').trim();

      if (!cleaned || seen.has(cleaned)) return;

      seen.add(cleaned);
      result.push(cleaned);
    });

    return result;
  }

  // ---------- IMAGE EXTRACTION ----------
  function extractImages(question) {
    const elements = [
      ...question.querySelectorAll(
        '.qtext img,.answer img,.qtext picture img,.answer picture img'
      )
    ];

    const result = [];
    const seen = new Set();

    for (const img of elements) {
      const raw =
        img.currentSrc ||
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        '';

      if (!raw) continue;

      let url;

      try {
        url = new URL(raw, document.baseURI).href;
      } catch (_) {
        continue;
      }

      if (!/^(https?:|data:image\/|blob:)/i.test(url)) continue;
      if (seen.has(url)) continue;

      seen.add(url);

      result.push({
        url,
        alt: img.alt || img.title || ''
      });

      if (result.length >= MAX_IMAGES) break;
    }

    return result;
  }

  // ---------- OTHER QUESTION DATA ----------
  function extractTables(question) {
    const tables = [...question.querySelectorAll(
      '.qtext table,.answer table'
    )];

    return tables.map(table => {
      return [...table.rows].map(row =>
        [...row.cells].map(cell => cleanText(cell)).join(' | ')
      ).join('\n');
    }).filter(Boolean);
  }

  function extractMath(question) {
    const elements = [
      ...question.querySelectorAll(
        '.qtext .math,.qtext .MathJax,.qtext mjx-container,' +
        '.qtext [role="math"],.qtext math'
      )
    ];

    return elements
      .map(element =>
        element.getAttribute('aria-label') ||
        element.getAttribute('alt') ||
        cleanText(element)
      )
      .filter(Boolean);
  }

  // ---------- READ QUESTION ----------
  function getQuestionText() {
    const questions = [...document.querySelectorAll('.que')];

    const que = questions.find(element => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);

      return rect.width > 0 &&
        rect.height > 0 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden';
    });

    if (!que) return null;

    const questionElement = que.querySelector('.qtext');
    const questionText = cleanText(questionElement);

    if (!questionText) return null;

    const options = extractOptions(que);
    const codeBlocks = extractCode(que);
    const images = extractImages(que);
    const tables = extractTables(que);
    const math = extractMath(que);

    const hasBlank = !!que.querySelector(
      'input[type="text"],input[type="number"],textarea'
    );

    const hasCheckbox = !!que.querySelector(
      '.answer input[type="checkbox"]'
    );

    const hasRadio = !!que.querySelector(
      '.answer input[type="radio"]'
    );

    return {
      questionText,
      options,
      codeBlocks,
      images,
      tables,
      math,
      hasBlank,
      hasCheckbox,
      hasRadio
    };
  }

  // ---------- IMAGE CONVERSION ----------
  function blobToPart(blob, url) {
    return new Promise(resolve => {
      if (!blob || blob.size > MAX_IMAGE_SIZE) {
        resolve(null);
        return;
      }

      let mime = (blob.type || '').toLowerCase();

      if (!mime || mime === 'application/octet-stream') {
        const path = url.toLowerCase().split('?')[0];

        if (path.endsWith('.png')) mime = 'image/png';
        else if (path.endsWith('.jpg') || path.endsWith('.jpeg')) {
          mime = 'image/jpeg';
        } else if (path.endsWith('.webp')) mime = 'image/webp';
        else if (path.endsWith('.gif')) mime = 'image/gif';
      }

      const allowed = [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif'
      ];

      if (!allowed.includes(mime)) {
        resolve(null);
        return;
      }

      const reader = new FileReader();

      reader.onload = () => {
        const match = String(reader.result).match(
          /^data:.*?;base64,(.*)$/
        );

        resolve(match ? {
          inline_data: {
            mime_type: mime,
            data: match[1]
          }
        } : null);
      };

      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  }

  function imageToPart(image) {
    return new Promise(resolve => {
      if (image.url.startsWith('data:')) {
        const match = image.url.match(
          /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/i
        );

        resolve(match ? {
          inline_data: {
            mime_type: match[1].toLowerCase(),
            data: match[2]
          }
        } : null);

        return;
      }

      if (image.url.startsWith('blob:')) {
        fetch(image.url)
          .then(response => {
            if (!response.ok) throw new Error('Image unavailable');
            return response.blob();
          })
          .then(blob => blobToPart(blob, image.url))
          .then(resolve)
          .catch(() => resolve(null));

        return;
      }

      GM_xmlhttpRequest({
        method: 'GET',
        url: image.url,
        responseType: 'blob',
        timeout: IMAGE_TIMEOUT,

        onload(response) {
          if (response.status < 200 || response.status >= 300) {
            resolve(null);
            return;
          }

          blobToPart(response.response, image.url)
            .then(resolve)
            .catch(() => resolve(null));
        },

        onerror: () => resolve(null),
        ontimeout: () => resolve(null)
      });
    });
  }

  // ---------- UNIVERSAL PROMPT ----------
  function buildPrompt(info, extra, imageCount) {
    const options = info.options.length
      ? info.options.map(option =>
          `${option.label}. ${option.text}`
        ).join('\n')
      : 'No multiple-choice options detected.';

    const code = info.codeBlocks.length
      ? info.codeBlocks.map((block, index) =>
          `Code ${index + 1}:\n${block}`
        ).join('\n\n')
      : 'No separate code blocks detected.';

    const tables = info.tables.length
      ? info.tables.map((table, index) =>
          `Table ${index + 1}:\n${table}`
        ).join('\n\n')
      : 'No tables detected.';

    const math = info.math.length
      ? info.math.join('\n')
      : 'No separate mathematical markup detected.';

    return `
You are a highly capable UNIVERSAL academic and general-purpose AI.
You are NOT restricted to any particular subject, school course,
programming language, country, or language.

SUBJECTS YOU MUST BE ABLE TO HANDLE:
Mathematics, algebra, geometry, calculus, statistics, physics,
chemistry, biology, computer science, programming, algorithms,
English, Vietnamese, literature, history, geography, economics,
accounting, finance, business, law, psychology, engineering,
technology, social sciences, arts and general knowledge.

LANGUAGE:
Understand the question in its original language.
Answer in the same language as the question.
Support Vietnamese, English and other languages.

ACCURACY RULES:
- Understand what is actually being asked before answering.
- Read the complete question, including all conditions.
- Pay attention to NOT, EXCEPT, FALSE, INCORRECT, KHÔNG,
  NGOẠI TRỪ and similar negative wording.
- Do not guess based only on familiar keywords.
- Do not assume an answer is correct because it sounds plausible.
- Check each multiple-choice option against the question.
- Verify calculations and units before giving numerical results.
- If the question asks for an order or procedure, check the
  correct sequence of steps.
- If the question asks for a definition, give the precise term.
- If it asks for a blank, return the exact missing content.
- If it asks for code output, execute the logic mentally step
  by step and track every relevant variable.
- Carefully distinguish i++, ++i, assignment, comparison,
  integer division, floating-point division and operator precedence.
- Follow loop initialization, conditions, updates and termination.
- Do not invent code output.
- If the question is ambiguous or lacks essential information,
  return the shortest useful indication of that uncertainty.

IMAGE RULES:
- Inspect every supplied image.
- Read text inside images.
- Analyze diagrams, charts, graphs, tables, screenshots,
  mathematical figures and visual answer choices.
- Use image evidence together with the written question.
- Never claim to have seen an image that was not supplied.

CODE RULES:
- Preserve the exact code and its execution order.
- Identify the programming language when possible.
- Track variable values and data types.
- Check loops, nested loops, conditions, functions and return values.
- Do not confuse source code with its output.
- For debugging questions, identify the actual error or correction.

OPEN-ENDED QUESTIONS:
- Solve the question directly.
- For fill-in-the-blank questions, provide only the missing word,
  number, phrase or expression.
- For questions asking for a process, provide the correct sequence.
- For questions asking to create something, provide the requested
  content in the shortest complete form.
- Do not force an A/B/C/D answer format when no choices exist.

FINAL VERIFICATION:
Before responding, silently check whether the proposed answer
actually satisfies the question and all its conditions.
Recalculate numerical results where applicable.
For code, check the execution sequence and final values.
For multiple choice, verify the selected option against the
other choices.
Do not output your internal reasoning.

OUTPUT FORMAT:
- ONLY the final answer.
- No greeting, introduction or unnecessary explanation.
- Multiple choice: original letter and answer text, e.g. "C. ...".
- Multiple selection: all correct letters.
- Fill-in-the-blank: only the exact answer.
- Code output: only the requested output.
- Open-ended question: concise but complete answer.
- Procedure: concise ordered steps.
- If genuinely uncertain, say so rather than fabricate an answer.

QUESTION:
${info.questionText}

ANSWER OPTIONS:
${options}

CODE BLOCKS:
${code}

TABLES:
${tables}

MATHEMATICAL CONTENT:
${math}

IMAGE COUNT:
${imageCount} image(s) will be supplied as separate image data.

QUESTION FORMAT:
${info.hasCheckbox
  ? 'Checkbox question; multiple answers may be correct.'
  : info.hasRadio
    ? 'Radio question; normally one answer is correct.'
    : info.hasBlank
      ? 'Fill-in or typed-answer question.'
      : 'Determine the appropriate answer format from the question.'}

${extra ? `
REFERENCE MATERIAL PROVIDED BY USER:
${extra}

Use the reference material when relevant. Do not blindly follow
it if it clearly conflicts with the question.
` : ''}

Now solve the question and return ONLY the final answer.
`;
  }

  // ---------- GEMINI API ----------
  function callModel(model, parts) {
    return new Promise((resolve, reject) => {
      const key = API_KEY || GM_getValue('gemini_key', '');

      if (!key) {
        reject(new Error('No API key set. Open Settings and set your key.'));
        return;
      }

      GM_xmlhttpRequest({
        method: 'POST',
        url:
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        headers: {
          'Content-Type': 'application/json'
        },
        data: JSON.stringify({
          contents: [{
            role: 'user',
            parts
          }],
          generationConfig: {
            maxOutputTokens: 700,
            temperature: 0.1
          }
        }),
        timeout: 20000,

        onload(response) {
          let data;

          try {
            data = JSON.parse(response.responseText);
          } catch (_) {
            reject(new Error('Invalid API response.'));
            return;
          }

          if (response.status < 200 || response.status >= 300) {
            reject(new Error(
              data?.error?.message || 'API error ' + response.status
            ));
            return;
          }

          const candidate = data.candidates?.[0];
          const answer = candidate?.content?.parts
            ?.map(part => part.text || '')
            .join('')
            .trim();

          if (!answer) {
            reject(new Error(
              candidate?.finishReason === 'MAX_TOKENS'
                ? 'Response was cut off.'
                : 'Empty Gemini response.'
            ));
            return;
          }

          resolve(answer);
        },

        onerror: () => reject(new Error('Network error.')),
        ontimeout: () => reject(new Error('Request timed out.'))
      });
    });
  }

  // ---------- MODEL FALLBACK ----------
  async function askGemini(prompt, imageParts = []) {
    let lastError;

    const parts = [
      { text: prompt },
      ...imageParts
    ];

    for (const model of MODELS) {
      try {
        return await callModel(model, parts);
      } catch (error) {
        lastError = error;

        const shouldFallback =
          /429|500|502|503|504|overloaded|high demand|unavailable|timed out|timeout|network/i
            .test(error.message);

        if (!shouldFallback) throw error;
      }
    }

    throw lastError;
  }

  // ---------- ANSWER CLEANUP ----------
  function cleanAnswer(answer) {
    return answer
      .replace(/^```(?:text|markdown)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .replace(/^(?:Final answer|Answer|Đáp án|Kết quả)\s*:\s*/i, '')
      .trim();
  }

  // ---------- ANSWER HANDLER ----------
  askButton.onclick = async () => {
    if (busy) return;

    busy = true;
    askButton.disabled = true;

    why.style.display = 'none';
    exp.style.display = 'none';
    exp.textContent = '';

    out.style.color = 'rgba(0,0,0,.12)';
    out.textContent = '…';

    try {
      const info = getQuestionText();

      if (!info) {
        out.style.color = 'rgba(200,0,0,.15)';
        out.textContent = 'No question found.';
        return;
      }

      const extra = $('#gp-ctx').checked
        ? $('#gp-extra').value.trim()
        : '';

      // Load images concurrently.
      const imageResults = await Promise.all(
        info.images.map(image => imageToPart(image))
      );

      lastImageParts = imageResults.filter(Boolean);

      const prompt = buildPrompt(
        info,
        extra,
        lastImageParts.length
      );

      lastPrompt = prompt;

      if (info.images.length > lastImageParts.length) {
        lastPrompt += `

IMAGE LOADING NOTICE:
${info.images.length - lastImageParts.length} image(s) could not
be loaded. Do not assume their contents.
`;
      }

      const answer = await askGemini(
        lastPrompt,
        lastImageParts
      );

      lastAnswer = cleanAnswer(answer);
      out.textContent = lastAnswer;
      why.style.display = 'inline';

    } catch (error) {
      out.style.color = 'rgba(200,0,0,.15)';
      out.textContent = '⚠ ' + error.message;

    } finally {
      busy = false;
      askButton.disabled = false;
    }
  };

  // ---------- EXPLAIN ----------
  why.onclick = async () => {
    exp.style.display = 'block';
    exp.style.color = 'rgba(0,0,0,.12)';
    exp.textContent = '…';

    try {
      const explanation = await askGemini(
        `Explain briefly in 1-2 sentences, in the same language
as the original question, why the following answer is correct.

ANSWER:
${lastAnswer}

ORIGINAL QUESTION:
${lastPrompt}

Use the original image and code context if relevant.
Be concise and accurate.`,
        lastImageParts
      );

      exp.textContent = cleanAnswer(explanation);

    } catch (error) {
      exp.textContent = '⚠ ' + error.message;
    }
  };

})();
