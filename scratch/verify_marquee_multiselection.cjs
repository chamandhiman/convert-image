const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9785;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-marquee-' + Date.now());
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
  async function dragFromTo(x1, y1, x2, y2, modifiers = 0) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1, modifiers });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1, modifiers });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (x1 + x2) / 2, y: (y1 + y2) / 2, buttons: 1, modifiers });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y: y2, buttons: 1, modifiers });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1, modifiers });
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
    const vkMap = { Enter: 13, Escape: 27 };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode: vkMap[key] || 0 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: vkMap[key] || 0 });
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

    // Add Shape 1
    await clickSelector('[data-testid="tool-rect"]');
    await sleep(100);
    await dragFromTo(stage.left + 80, stage.top + 80, stage.left + 150, stage.top + 140);
    await sleep(200);

    // Add Text layer
    await clickSelector('[data-testid="tool-text"]');
    await sleep(100);
    await clickAt(stage.left + 180, stage.top + 100);
    await sleep(200);
    await send('Input.insertText', { text: 'Layer2' });
    await sleep(150);
    await pressKey('Enter', 'Enter', 2);
    await sleep(200);

    // Add Shape 2 (further down, for Shift-drag test)
    await clickSelector('[data-testid="tool-rect"]');
    await sleep(100);
    await dragFromTo(stage.left + 100, stage.top + 260, stage.left + 180, stage.top + 320);
    await sleep(200);

    // Switch to Move Tool
    await clickSelector('[data-testid="tool-move"]');
    await sleep(150);

    const preMarquee = await evalExpr(`(() => {
      const el = document.elementFromPoint(${stage.left + 30}, ${stage.top + 30});
      const moveBtn = document.querySelector('[data-testid="tool-move"]');
      return {
        hitTag: el?.tagName,
        hitTestId: el?.getAttribute?.('data-testid'),
        hitLayerId: el?.closest?.('[data-layer-id]')?.getAttribute?.('data-layer-id'),
        hitClass: el?.className?.toString?.().slice(0, 80),
        moveActive: moveBtn?.getAttribute('aria-pressed') || moveBtn?.className,
      };
    })()`);
    console.log('Pre-marquee probe:', JSON.stringify(preMarquee));

    // Marquee drag starting over the locked Background area (stage.left + 30, stage.top + 30) across Shape 1 + Text
    await dragFromTo(stage.left + 30, stage.top + 30, stage.left + 340, stage.top + 200);
    await sleep(250);

    const sel1 = await evalExpr(`(() => {
      const allStageLayers = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]')).map(el => ({
        id: el.getAttribute('data-layer-id'),
        selected: el.getAttribute('data-layer-selected'),
        l: el.style.left, t: el.style.top, w: el.style.width, h: el.style.height
      }));
      const selected = allStageLayers.filter(x => x.selected === 'true').map(x => x.id);
      const stageEl = document.querySelector('[data-canvas-stage="true"]');
      const stageText = stageEl?.innerText || '';
      const hasBlackBadge = Boolean(
        document.querySelector('[data-testid="multi-selection-count-badge"]') ||
        /Layers Selected|Objects Selected/i.test(stageText)
      );
      const hasMultiTransform = Boolean(document.querySelector('[data-testid="multi-drag-surface"]'));
      return { allStageLayers, selected, hasBlackBadge, hasMultiTransform };
    })()`);
    console.log('1. Marquee over locked background:', JSON.stringify(sel1));
    if (sel1.selected.length !== 2 || sel1.selected.includes('background')) {
      throw new Error('Expected 2 non-background layers selected, got ' + JSON.stringify(sel1));
    }
    if (sel1.hasBlackBadge) {
      throw new Error('Black selection label still present on canvas!');
    }
    if (!sel1.hasMultiTransform) {
      throw new Error('Combined multi-transform box missing!');
    }

    // Move selected objects together via multi-drag-surface
    const beforePos = await evalExpr(`(() => {
      const bg = document.querySelector('[data-layer-id="background"]');
      const txt = document.querySelector('[data-layer-type="text"]');
      return { bgLeft: bg.style.left, bgTop: bg.style.top, txtLeft: txt.style.left, txtTop: txt.style.top };
    })()`);
    const dragPt = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="multi-drag-surface"]');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await dragFromTo(dragPt.x, dragPt.y, dragPt.x + 30, dragPt.y + 25);
    await sleep(200);
    const afterPos = await evalExpr(`(() => {
      const bg = document.querySelector('[data-layer-id="background"]');
      const txt = document.querySelector('[data-layer-type="text"]');
      return { bgLeft: bg.style.left, bgTop: bg.style.top, txtLeft: txt.style.left, txtTop: txt.style.top };
    })()`);
    console.log('2. Group move:', { beforePos, afterPos });
    if (afterPos.bgLeft !== beforePos.bgLeft || afterPos.bgTop !== beforePos.bgTop) {
      throw new Error('Background moved unexpectedly!');
    }
    if (afterPos.txtLeft === beforePos.txtLeft || afterPos.txtTop === beforePos.txtTop) {
      throw new Error('Selected text layer did not move with group!');
    }

    // Shift-drag to add Shape 2 (modifiers: 8 = Shift in CDP)
    await dragFromTo(stage.left + 30, stage.top + 240, stage.left + 210, stage.top + 340, 8);
    await sleep(250);
    const afterShift = await evalExpr(`Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-selected="true"]')).map(el => el.getAttribute('data-layer-id'))`);
    console.log('3. After Shift-drag:', afterShift);
    if (afterShift.length !== 3) {
      throw new Error('Expected 3 layers selected after Shift-drag, got ' + JSON.stringify(afterShift));
    }

    console.log('MARQUEE & MULTI-SELECTION SUITE: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('MARQUEE & MULTI-SELECTION SUITE: FAIL', err);
  process.exit(1);
});
