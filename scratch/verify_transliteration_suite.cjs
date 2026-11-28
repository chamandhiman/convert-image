const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9781;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-translit-' + Date.now());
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
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
  }
  async function setSelectValue(selector, val) {
    await clickSelector(selector);
    await sleep(150);
    await clickSelector(`[data-lang-option="${val}"]`);
    await sleep(150);
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        const t = list.find((x) => x.type === 'page');
        if (t?.webSocketDebuggerUrl) { wsUrl = t.webSocketDebuggerUrl; break; }
      } catch {}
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

    // 1. Open Text Tool and verify English is selected by default
    await clickSelector('[data-testid="tool-text"]');
    await sleep(200);
    const defaultLang = await evalExpr(`document.querySelector('[data-testid="select-text-input-language"]')?.getAttribute('data-value')`);
    console.log('1. Default language:', defaultLang);
    if (defaultLang !== 'en') throw new Error(`Expected default language 'en', got ${defaultLang}`);

    // 2. Type "Hello World" in English -> verify no popup & text stays English
    await clickAt(stage.left + 80, stage.top + 80);
    await sleep(200);
    await send('Input.insertText', { text: 'Hello World' });
    await sleep(200);
    const popupEn = await evalExpr(`Boolean(document.querySelector('[data-testid="transliteration-popup"]'))`);
    const valEn = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    console.log('2. English check:', { valEn, popupEn });
    if (valEn !== 'Hello World' || popupEn) throw new Error('English typing failed or showed popup');
    await pressKey('Enter', 'Enter', 2);
    await sleep(200);

    // 3. Switch to Hindi and verify font auto-switches to Noto Sans Devanagari
    await setSelectValue('[data-testid="select-text-input-language"]', 'hi');
    await sleep(500);
    const hiFont = await evalExpr(`document.querySelector('[data-testid="font-select-trigger"]')?.textContent?.trim()`);
    console.log('3. Hindi auto-font:', hiFont);
    if (!hiFont?.includes('Noto Sans Devanagari')) throw new Error(`Expected Noto Sans Devanagari, got ${hiFont}`);

    // 4. Create text layer, type "namaste", verify popup, click option 0 -> नमस्ते
    await clickAt(stage.left + 80, stage.top + 160);
    await sleep(250);
    await send('Input.insertText', { text: 'namaste' });
    await sleep(200);
    const hiPopupOpts = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="translit-option-"]')).map(el => el.textContent)`);
    console.log('4. Hindi popup options for "namaste":', JSON.stringify(hiPopupOpts));
    if (!hiPopupOpts.some((t) => t.includes('नमस्ते'))) throw new Error('Missing नमस्ते in Hindi suggestions');
    await clickSelector('[data-testid="translit-option-0"]');
    await sleep(200);

    // Type " mera naam " (Space commits transliteration)
    await send('Input.insertText', { text: ' mera' });
    await sleep(150);
    await pressKey(' ', 'Space');
    await sleep(150);
    await send('Input.insertText', { text: 'naam' });
    await sleep(150);
    await pressKey('Enter', 'Enter');
    await sleep(150);
    const hiTextVal = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    console.log('5. Hindi converted text:', hiTextVal);
    if (!hiTextVal.includes('नमस्ते') || !hiTextVal.includes('मेरा') || !hiTextVal.includes('नाम')) {
      throw new Error('Hindi conversion failed: ' + hiTextVal);
    }
    await pressKey('Enter', 'Enter', 2);
    await sleep(200);

    // 6. Switch to Punjabi -> verify Noto Sans Gurmukhi & "sat sri akal"
    await setSelectValue('[data-testid="select-text-input-language"]', 'pa');
    await sleep(500);
    const paFont = await evalExpr(`document.querySelector('[data-testid="font-select-trigger"]')?.textContent?.trim()`);
    console.log('6. Punjabi auto-font:', paFont);
    if (!paFont?.includes('Noto Sans Gurmukhi')) throw new Error(`Expected Noto Sans Gurmukhi, got ${paFont}`);

    await clickAt(stage.left + 80, stage.top + 250);
    await sleep(250);
    await send('Input.insertText', { text: 'sat' });
    await sleep(100);
    await pressKey(' ', 'Space');
    await sleep(100);
    await send('Input.insertText', { text: 'sri' });
    await sleep(100);
    await pressKey(' ', 'Space');
    await sleep(100);
    await send('Input.insertText', { text: 'akal' });
    await sleep(100);
    await pressKey('Enter', 'Enter');
    await sleep(150);
    const paTextVal = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    console.log('7. Punjabi converted text:', paTextVal);
    if (paTextVal !== 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ') {
      throw new Error(`Expected 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', got '${paTextVal}'`);
    }

    // 8. Test editing in the middle of an existing sentence + Escape closes popup
    await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'ਮੇਰਾ  ਦੋਸਤ');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.setSelectionRange(5, 5);
    })()`);
    await sleep(150);
    await send('Input.insertText', { text: 'naam' });
    await sleep(150);
    await pressKey('Enter', 'Enter');
    await sleep(150);
    const midVal = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    console.log('8. Mid-sentence edit:', midVal);
    if (midVal !== 'ਮੇਰਾ ਨਾਮ ਦੋਸਤ') throw new Error(`Expected 'ਮੇਰਾ ਨਾਮ ਦੋਸਤ', got '${midVal}'`);
    await pressKey('Enter', 'Enter', 2);
    await sleep(200);

    // 9. Document switch must NOT reset inputLanguage
    await clickSelector('[data-testid="status-doc-new-btn"]');
    await sleep(300);
    await clickSelector('[data-testid="tool-text"]');
    await sleep(200);
    const langAfterDocSwitch = await evalExpr(`document.querySelector('[data-testid="select-text-input-language"]')?.getAttribute('data-value')`);
    console.log('9. Language after doc switch:', langAfterDocSwitch);
    if (langAfterDocSwitch !== 'pa') throw new Error(`Expected language 'pa' preserved after doc switch, got ${langAfterDocSwitch}`);

    // 10. Mobile viewport check (390x844)
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    const mobHasLang = await evalExpr(`Boolean(document.querySelector('[data-testid="select-text-input-language"]'))`);
    console.log('10. Mobile language selector present:', mobHasLang);
    if (!mobHasLang) throw new Error('Mobile language selector missing');

    console.log('TRANSLITERATION SUITE: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('TRANSLITERATION SUITE: FAIL', err);
  process.exit(1);
});

