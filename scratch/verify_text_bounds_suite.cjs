const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9783;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-bounds-' + Date.now());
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
  async function dragFromTo(x1, y1, x2, y2) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y: y2, buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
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

    // Wait for editor welcome screen to mount
    for (let i = 0; i < 30; i++) {
      const hasInput = await evalExpr(`Boolean(document.querySelector('input[type="file"]'))`);
      if (hasInput) break;
      await sleep(250);
    }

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
    if (!stage) throw new Error('Stage not found');

    await clickSelector('[data-testid="tool-text"]');
    await sleep(200);

    // 1 & 2. Point text with long English sentence expands horizontally without wrapping
    await clickAt(stage.left + 40, stage.top + 40);
    await sleep(200);
    const initialRect = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      return ta ? { clientWidth: ta.clientWidth, clientHeight: ta.clientHeight } : null;
    })()`);
    await send('Input.insertText', { text: 'This is a long horizontal point text sentence' });
    await sleep(200);
    const expandedRect = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      return { clientWidth: ta.clientWidth, clientHeight: ta.clientHeight, scrollWidth: ta.scrollWidth, scrollHeight: ta.scrollHeight };
    })()`);
    console.log('1. Point text English:', { initialW: initialRect.clientWidth, expandedRect });
    if (expandedRect.clientWidth <= initialRect.clientWidth * 3) {
      throw new Error('Point text did not expand horizontally: ' + JSON.stringify(expandedRect));
    }
    if (expandedRect.clientHeight > 75) {
      throw new Error('Point text wrapped unexpectedly into multiple lines: ' + JSON.stringify(expandedRect));
    }

    // 7. Add multiple lines with Enter -> vertical expansion
    await send('Input.insertText', { text: '\nSecond line here' });
    await sleep(200);
    const multiLineRect = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      return { clientWidth: ta.clientWidth, clientHeight: ta.clientHeight };
    })()`);
    console.log('2. Multi-line point text height:', multiLineRect.clientHeight);
    if (multiLineRect.clientHeight <= expandedRect.clientHeight + 20) {
      throw new Error('Point text did not expand vertically on Enter');
    }
    await pressKey('Enter', 'Enter', 2); // commit
    await sleep(200);

    // 3 & 4. Hindi point text "नमस्ते दुनिया कैसे हो" fits its outline cleanly
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    await clickSelector('[data-lang-option="hi"]');
    await sleep(500);
    await clickAt(stage.left + 40, stage.top + 140);
    await sleep(200);
    await send('Input.insertText', { text: 'नमस्ते दुनिया कैसे हो' });
    await sleep(250);
    const hiEditorRect = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      return { clientWidth: ta.clientWidth, clientHeight: ta.clientHeight, scrollWidth: ta.scrollWidth, scrollHeight: ta.scrollHeight };
    })()`);
    console.log('3. Hindi point text rect:', hiEditorRect);
    if (hiEditorRect.scrollWidth > hiEditorRect.clientWidth + 4) {
      throw new Error('Hindi text overflows editing outline horizontally: ' + JSON.stringify(hiEditorRect));
    }
    if (hiEditorRect.scrollHeight > hiEditorRect.clientHeight + 4) {
      throw new Error('Hindi text overflows editing outline vertically: ' + JSON.stringify(hiEditorRect));
    }
    await pressKey('Enter', 'Enter', 2); // commit
    await sleep(200);

    // 5 & 6. Punjabi point text "ਸਤ ਸ੍ਰੀ ਅਕਾਲ"
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    await clickSelector('[data-lang-option="pa"]');
    await sleep(500);
    await clickAt(stage.left + 40, stage.top + 220);
    await sleep(200);
    await send('Input.insertText', { text: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ' });
    await sleep(250);
    const paEditorRect = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      return { clientWidth: ta.clientWidth, clientHeight: ta.clientHeight, scrollWidth: ta.scrollWidth, scrollHeight: ta.scrollHeight };
    })()`);
    console.log('4. Punjabi point text rect:', paEditorRect);
    if (paEditorRect.scrollWidth > paEditorRect.clientWidth + 4 || paEditorRect.scrollHeight > paEditorRect.clientHeight + 4) {
      throw new Error('Punjabi text overflows editing outline: ' + JSON.stringify(paEditorRect));
    }

    // 8. Change font size while editing -> bounds update
    await evalExpr(`(() => {
      const sel = document.querySelector('[title="Font Size (pixels)"] select');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, '64');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(250);
    const paResizedRect = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      const cont = document.querySelector('[data-testid="text-draft-container"]');
      const mirror = document.querySelector('[data-text-measure-mirror="true"]');
      return {
        clientWidth: ta.clientWidth,
        clientHeight: ta.clientHeight,
        scrollWidth: ta.scrollWidth,
        scrollHeight: ta.scrollHeight,
        contW: cont?.style?.width,
        contMinH: cont?.style?.minHeight,
        taFontSize: ta.style.fontSize,
        taH: ta.style.height,
        mirrorW: mirror?.getBoundingClientRect()?.width,
        mirrorStyleW: mirror?.style?.width,
        mirrorFS: mirror?.style?.fontSize,
        mirrorText: mirror?.textContent,
        dbg: window.__dbgDraftUpdate,
      };
    })()`);
    console.log('5. Punjabi after fontSize=64:', paResizedRect);
    if (paResizedRect.clientWidth <= paEditorRect.clientWidth + 40 || paResizedRect.clientHeight <= paEditorRect.clientHeight + 15) {
      throw new Error('Bounds did not grow after fontSize increase');
    }
    await pressKey('Enter', 'Enter', 2); // commit
    await sleep(200);

    // 10. Paragraph text via click-and-drag -> fixed width, grows vertically
    await clickSelector('[data-testid="select-text-input-language"]');
    await sleep(150);
    await clickSelector('[data-lang-option="en"]');
    await sleep(200);
    await dragFromTo(stage.left + 40, stage.top + 300, stage.left + 200, stage.top + 360);
    await sleep(250);
    const paraInitial = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      return { clientWidth: ta.clientWidth, clientHeight: ta.clientHeight };
    })()`);
    await send('Input.insertText', { text: 'Paragraph text must wrap cleanly inside this fixed width box and expand vertically across multiple lines.' });
    await sleep(250);
    const paraAfter = await evalExpr(`(() => {
      const ta = document.querySelector('[data-testid="inline-text-editor"]');
      return { clientWidth: ta.clientWidth, clientHeight: ta.clientHeight, scrollHeight: ta.scrollHeight };
    })()`);
    console.log('6. Paragraph text:', { initialW: paraInitial.clientWidth, initialH: paraInitial.clientHeight, after: paraAfter });
    if (Math.abs(paraAfter.clientWidth - paraInitial.clientWidth) > 2) {
      throw new Error('Paragraph text width changed unexpectedly: ' + JSON.stringify({ paraInitial, paraAfter }));
    }
    if (paraAfter.clientHeight <= paraInitial.clientHeight + 30) {
      throw new Error('Paragraph text did not expand vertically: ' + JSON.stringify(paraAfter));
    }

    console.log('TEXT BOUNDS SUITE: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('TEXT BOUNDS SUITE: FAIL', err);
  process.exit(1);
});

