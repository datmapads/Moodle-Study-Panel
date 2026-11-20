# Moodle Gemini Study Panel

A lightweight Tampermonkey userscript that integrates Google Gemini AI directly into Moodle quizzes.

Get AI-generated answers to quiz questions through a compact, draggable floating panel without leaving the Moodle page.

## Features

- **AI-Powered Answers** – Uses Google Gemini to analyze quiz questions and generate answers.
- **Multiple Model Support** – Automatically tries alternative Gemini models if the primary model is unavailable.
- **Compact Floating Panel** – Minimal interface that stays out of the way.
- **Draggable Interface** – Move the panel anywhere on the screen.
- **Quick Explanations** – Get short explanations for generated answers.
- **Extra Context** – Add reference materials, lecture slides, or notes to improve answer accuracy.
- **API Key Management** – Store your Gemini API key locally through Tampermonkey.
- **Automatic Question Detection** – Extracts visible question text and answer options from Moodle.

## Requirements

- Google Chrome or another Chromium-based browser
- Tampermonkey browser extension
- Google Gemini API Key

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. Create a new userscript.
3. Copy the contents of `Moodle-Gemini-Study-Panel.user.js` into the editor.
4. Save the script.
5. Open a supported Moodle quiz page.

## Configuration

1. Open the floating panel on Moodle.
2. Click the settings icon (⚙).
3. Select **Set API key**.
4. Enter your Google Gemini API key.

Get your API key from [Google AI Studio](https://aistudio.google.com/apikey).

## Usage

- Click **Answer** to analyze the current quiz question.
- Click **Explain** to get a brief explanation of the generated answer.
- Enable **Extra context** to provide additional reference materials.
- Drag the panel header to reposition the interface.
- Use the minimize button to collapse the panel.

## Supported Models

- `gemini-flash-lite-latest`
- `gemini-flash-latest`

## Privacy

The script extracts the currently displayed quiz question and its answer options and sends them to the Google Gemini API for processing.

Your API key is stored locally using Tampermonkey's storage functionality. It is not included in this repository by default.

Avoid sharing sensitive information or confidential course materials.

## Disclaimer

This project is an unofficial, community-made userscript and is not affiliated with, endorsed by, or supported by Moodle or Google.

Use this tool responsibly and follow your institution's academic integrity policies.

## License

MIT License
