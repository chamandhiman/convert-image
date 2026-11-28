const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9784;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-styles-' + Date.now());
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

  async function applyAllLayerStyles() {
    await clickSelector('[data-testid="layer-panel-fx-btn"]');
    await sleep(250);
    for (const id of ['innerShadow', 'innerGlow', 'stroke', 'patternOverlay', 'bevelEmboss', 'satin']) {
      await clickSelector(`[data-testid="effect-tab-${id}"]`);
      await sleep(50);
    }
    await clickSelector('[data-testid="blending-apply-btn"]');
    await sleep(250);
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

    for (let i = 0; i < 30; i++) {
      const hasInput = await evalExpr(`Boolean(document.querySelector('input[type="file"]'))`);
      if (hasInput) break;
      await sleep(250);
    }
    await evalExpr(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const accept = btns.find(b => /accept|agree|got it|ok/i.test(b.textContent || ''));
      if (accept) accept.click();
    })()`);
    await sleep(200);

    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    const stage = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      if (!s) return null;
      const r = s.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    if (!stage) throw new Error('Stage not found');

    // 1. Create Text Layer & apply Inner Shadow, Inner Glow, Stroke, Pattern Overlay, Bevel & Emboss, Satin
    await clickSelector('[data-testid="tool-text"]');
    await sleep(150);
    await clickAt(stage.left + 60, stage.top + 80);
    await sleep(200);
    await send('Input.insertText', { text: 'BevelText' });
    await sleep(150);
    await pressKey('Enter', 'Enter', 2);
    await sleep(200);

    await applyAllLayerStyles();

    const textFx = await evalExpr(`(() => {
      const el = document.querySelector('[data-layer-type="text"]');
      const id = el?.getAttribute('data-layer-id');
      const filterEl = id ? document.getElementById('layer-fx-' + id) : null;
      return {
        id,
        filterCss: el?.style?.filter || '',
        hasFilterNode: Boolean(filterEl),
        hasSpecular: Boolean(filterEl?.querySelector('feSpecularLighting')),
        hasMorphology: Boolean(filterEl?.querySelector('feMorphology')),
        hasTile: Boolean(filterEl?.querySelector('feTile')),
        hasXor: Boolean(filterEl?.querySelector('feComposite[operator="xor"]')),
      };
    })()`);
    console.log('1. Text layer FX:', JSON.stringify(textFx));
    if (!textFx.hasFilterNode || !textFx.filterCss.includes('layer-fx-') || !textFx.hasSpecular || !textFx.hasMorphology || !textFx.hasTile || !textFx.hasXor) {
      throw new Error('Text layer FX missing primitives: ' + JSON.stringify(textFx));
    }

    // 2. Create Shape Layer & apply the same effects
    await clickSelector('[data-testid="tool-rect"]');
    await sleep(150);
    await dragFromTo(stage.left + 80, stage.top + 160, stage.left + 220, stage.top + 280);
    await sleep(250);

    await applyAllLayerStyles();

    const shapeFx = await evalExpr(`(() => {
      const el = document.querySelector('[data-layer-type="shape"]');
      const id = el?.getAttribute('data-layer-id');
      const filterEl = id ? document.getElementById('layer-fx-' + id) : null;
      return {
        id,
        filterCss: el?.style?.filter || '',
        hasFilterNode: Boolean(filterEl),
        hasSpecular: Boolean(filterEl?.querySelector('feSpecularLighting')),
        hasMorphology: Boolean(filterEl?.querySelector('feMorphology')),
        hasTile: Boolean(filterEl?.querySelector('feTile')),
        hasXor: Boolean(filterEl?.querySelector('feComposite[operator="xor"]')),
      };
    })()`);
    console.log('2. Shape layer FX:', JSON.stringify(shapeFx));
    if (!shapeFx.hasFilterNode || !shapeFx.filterCss.includes('layer-fx-') || !shapeFx.hasSpecular || !shapeFx.hasMorphology || !shapeFx.hasTile || !shapeFx.hasXor) {
      throw new Error('Shape layer FX missing primitives: ' + JSON.stringify(shapeFx));
    }

    console.log('LAYER STYLES SUITE: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('LAYER STYLES SUITE: FAIL', err);
  process.exit(1);
});
