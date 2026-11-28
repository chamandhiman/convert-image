const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9782;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-all-langs-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1440,900',
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);
  let ws = null;
  let msgId = 1;
  const pending = new Map();
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evalExpr(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }
  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async function clickSelector(selector) {
    const pt = await evalExpr(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!pt) throw new Error(`Missing element: ${selector}`);
    await clickAt(pt.x, pt.y);
  }
  async function pressKey(key, code = key, modifiers = 0) {
    const vkMap = { ArrowDown: 40, ArrowUp: 38, Enter: 13, Escape: 27, ' ': 32 };
    const windowsVirtualKeyCode = vkMap[key] || 0;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode });
  }
  async function selectLanguage(langId) {
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    await clickSelector(`[data-lang-option="${langId}"]`);
    await sleep(250);
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        const t = list.find((x) => x.type === 'page');
        if (t?.webSocketDebuggerUrl) { wsUrl = t.webSocketDebuggerUrl; break; }
      } catch { }
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    // Dismiss cookie consent if present
    await evalExpr(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const accept = btns.find(b => /accept|agree|got it|ok/i.test(b.textContent || ''));
      if (accept) accept.click();
    })()`);
    await sleep(300);

    // Load canvas via sample photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    let stage = null;
    for (let i = 0; i < 20; i++) {
      stage = await evalExpr(`(() => {
        const s = document.querySelector('[data-canvas-stage="true"]');
        if (!s) return null;
        const r = s.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      })()`);
      if (stage) break;
      await sleep(300);
    }
    if (!stage) {
      const bodySnippet = await evalExpr(`(document.body?.innerText || '').slice(0, 300)`);
      throw new Error('Stage not found. Page text: ' + bodySnippet);
    }

    await clickSelector('[data-testid="tool-text"]');
    await sleep(200);

    // 1. Check click-to-open, unclipped height below trigger, click-again-to-close, click-outside, Escape, ArrowUp/Down+Enter
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    const ddGeom = await evalExpr(`(() => {
      const trig = document.querySelector('[data-testid="select-text-input-language"]');
      const dd = document.querySelector('[data-testid="input-language-dropdown"]');
      if (!trig || !dd) return null;
      const tr = trig.getBoundingClientRect();
      const dr = dd.getBoundingClientRect();
      return {
        triggerBottom: tr.bottom,
        ddTop: dr.top,
        ddHeight: dr.height,
        ddWidth: dr.width,
        langCount: document.querySelectorAll('[data-lang-option]').length,
      };
    })()`);
    console.log('Dropdown geometry:', JSON.stringify(ddGeom));
    if (!ddGeom || ddGeom.langCount !== 20 || ddGeom.ddHeight < 150 || ddGeom.ddTop < ddGeom.triggerBottom - 2) {
      throw new Error('Dropdown clipped or missing options: ' + JSON.stringify(ddGeom));
    }

    // Click selector again -> closes dropdown
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    const closedAfterReclick = await evalExpr(`!document.querySelector('[data-testid="input-language-dropdown"]')`);
    if (!closedAfterReclick) throw new Error('Clicking selector again did not close dropdown');

    // Click selector -> open, click outside -> close
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    await clickAt(500, 10);
    await sleep(150);
    const closedAfterOutside = await evalExpr(`!document.querySelector('[data-testid="input-language-dropdown"]')`);
    if (!closedAfterOutside) throw new Error('Clicking outside did not close dropdown');

    // Open -> ArrowDown + Enter selects Hindi
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    await pressKey('ArrowDown', 'ArrowDown');
    await sleep(150);
    const dbg = await evalExpr(`({
      activeTag: document.activeElement?.tagName,
      activeTestId: document.activeElement?.getAttribute('data-testid'),
      opts: Array.from(document.querySelectorAll('[data-lang-option]')).slice(0, 3).map(el => el.getAttribute('data-lang-option') + ':' + el.getAttribute('data-highlighted'))
    })`);
    console.log('After ArrowDown debug:', JSON.stringify(dbg));
    await pressKey('Enter', 'Enter');
    await sleep(150);
    const afterArrowEnter = await evalExpr(`document.querySelector('[data-testid="select-text-input-language"]')?.getAttribute('data-value')`);
    console.log('After ArrowDown+Enter:', afterArrowEnter);
    if (afterArrowEnter !== 'hi') throw new Error(`Expected 'hi' after ArrowDown+Enter, got ${afterArrowEnter}`);

    // Re-open, test search filter inside dropdown, Escape closes
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    await clickSelector('[data-testid="input-language-search"]');
    await send('Input.insertText', { text: 'Bengali' });
    await sleep(100);
    const filteredCount = await evalExpr(`document.querySelectorAll('[data-lang-option]').length`);
    if (filteredCount !== 1) throw new Error(`Expected 1 filtered result for Bengali, got ${filteredCount}`);
    // Close dropdown via Escape
    await pressKey('Escape', 'Escape');
    await sleep(150);
    const closedAfterEsc = await evalExpr(`!document.querySelector('[data-testid="input-language-dropdown"]')`);
    if (!closedAfterEsc) throw new Error('Escape did not close dropdown');

    // Test cases for transliteration languages
    const translitCases = [
      { lang: 'bn', word: 'namashkar', expected: 'নমস্কার', rtl: false },
      { lang: 'gu', word: 'namaste', expected: 'નમસ્તે', rtl: false },
      { lang: 'mr', word: 'namaste', expected: 'नमस्ते', rtl: false },
      { lang: 'ta', word: 'vanakkam', expected: 'வணக்கம்', rtl: false },
      { lang: 'te', word: 'namaskaram', expected: 'నమస్కారం', rtl: false },
      { lang: 'kn', word: 'namaskara', expected: 'ನಮಸ್ಕಾರ', rtl: false },
      { lang: 'ml', word: 'namaskaram', expected: 'നമസ്കാരം', rtl: false },
      { lang: 'or', word: 'namaskar', expected: 'ନମସ୍କାର', rtl: false },
      { lang: 'ur', word: 'shukriya', expected: 'شکریہ', rtl: true },
      { lang: 'ar', word: 'salam', expected: 'سلام', rtl: true },
      { lang: 'ru', word: 'privet', expected: 'привет', rtl: false },
      { lang: 'ja', word: 'konnichiwa', expected: 'こんにちは', rtl: false },
    ];

    for (const tc of translitCases) {
      await selectLanguage(tc.lang);
      await clickAt(stage.left + 80, stage.top + 80);
      await sleep(200);
      const editorDir = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.getAttribute('dir')`);
      if (tc.rtl && editorDir !== 'rtl') {
        throw new Error(`Expected dir="rtl" for ${tc.lang}, got ${editorDir}`);
      }
      await send('Input.insertText', { text: tc.word });
      await sleep(150);
      const opts = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="translit-option-"]')).map(el => el.textContent)`);
      if (!opts.some((o) => o.includes(tc.expected))) {
        throw new Error(`Lang ${tc.lang}: expected suggestion '${tc.expected}' for '${tc.word}', got ${JSON.stringify(opts)}`);
      }
      await pressKey('Enter', 'Enter');
      await sleep(100);
      const val = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
      if (!val.includes(tc.expected)) {
        throw new Error(`Lang ${tc.lang}: expected committed value '${tc.expected}', got '${val}'`);
      }
      console.log(`PASS [${tc.lang}] "${tc.word}" -> "${val.trim()}" (dir=${editorDir})`);
      await pressKey('Escape', 'Escape');
      await sleep(150);
    }

    // Test direct-mode languages (no popup, native typing)
    const directCases = [
      { lang: 'es', text: 'Hola España' },
      { lang: 'fr', text: 'Bonjour Français' },
      { lang: 'de', text: 'Grüße Deutschland' },
      { lang: 'pt', text: 'Olá São Paulo' },
      { lang: 'zh', text: '你好世界' },
    ];

    for (const dc of directCases) {
      await selectLanguage(dc.lang);
      await clickAt(stage.left + 80, stage.top + 80);
      await sleep(200);
      await send('Input.insertText', { text: dc.text });
      await sleep(150);
      const hasPopup = await evalExpr(`Boolean(document.querySelector('[data-testid="transliteration-popup"]'))`);
      const val = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
      if (hasPopup) throw new Error(`Lang ${dc.lang}: direct mode should NOT show transliteration popup`);
      if (val !== dc.text) throw new Error(`Lang ${dc.lang}: expected '${dc.text}', got '${val}'`);
      console.log(`PASS [${dc.lang}] direct mode "${val}"`);
      await pressKey('Escape', 'Escape');
      await sleep(150);
    }

    // Verify font-size selector remains independently functional
    const fontSizeVal = await evalExpr(`(() => {
      const sel = document.querySelector('[title="Font Size (pixels)"] select');
      if (!sel) return null;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, '48');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return sel.value;
    })()`);
    console.log('Font size selector independent check:', fontSizeVal);
    if (fontSizeVal !== '48') throw new Error('Font size selector failed to update: ' + fontSizeVal);

    console.log('ALL 17 NEW LANGUAGES SUITE: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('ALL 17 NEW LANGUAGES SUITE: FAIL', err);
  process.exit(1);
});
