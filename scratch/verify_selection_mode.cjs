const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9799;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-selmode-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1280,840',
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

  async function drag(x1, y1, x2, y2) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1 });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2), buttons: 1 });
    await sleep(30);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y: y2, buttons: 1 });
    await sleep(50);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(200);
  }

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await sleep(30);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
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
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    for (let i = 0; i < 30; i++) {
      const ready = await evalExpr(`Boolean(document.querySelector('header'))`);
      if (ready) break;
      await sleep(250);
    }
    await sleep(400);

    // Create 600x600 blank document
    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'File').click()`);
    await sleep(150);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-file"] button')).find(b => /New/i.test(b.textContent || '')).click()`);
    await sleep(200);
    await evalExpr(`Array.from(document.querySelectorAll('button')).find(b => /Create Project|Create Canvas/i.test(b.textContent || '')).click()`);
    await sleep(500);

    // Verify default Selection Mode is 'layer'
    const defaultMode = await evalExpr(`document.querySelector('[data-testid="select-selection-mode"]')?.value`);
    console.log('1. Default Selection Mode:', defaultMode);
    if (defaultMode !== 'layer') throw new Error('Expected default selectionMode to be layer, got ' + defaultMode);

    // Add 3 shapes: S0 (stays at default pos), S1 (dragged right), S2 (dragged down)
    for (let k = 0; k < 3; k++) {
      await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Layer').click()`);
      await sleep(100);
      await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /Shape/i.test(b.textContent || '')).click()`);
      await sleep(200);
    }

    const ids = await evalExpr(`Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"])')).map(e => e.getAttribute('data-layer-id'))`);
    console.log('2. Shapes:', ids);
    const [s0, s1, s2] = ids;

    // Switch to Move tool
    await evalExpr(`window.__editorSetTool('move')`);
    await sleep(150);

    // Move S2 (topmost) down by 140px, then S1 (now exposed) right by 150px so all 3 are non-overlapping
    const s2Center = await evalExpr(`(() => { const r = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s2}"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2 + 25), y: Math.round(r.top + r.height/2 + 15) }; })()`);
    await evalExpr(`document.querySelector('[data-testid="layer-row-${s2}"]').click()`);
    await sleep(100);
    await drag(s2Center.x, s2Center.y, s2Center.x, s2Center.y + 140);

    const s1Center = await evalExpr(`(() => { const r = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s1}"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2 + 25), y: Math.round(r.top + r.height/2 + 15) }; })()`);
    await evalExpr(`document.querySelector('[data-testid="layer-row-${s1}"]').click()`);
    await sleep(100);
    await drag(s1Center.x, s1Center.y, s1Center.x + 150, s1Center.y);
    console.log('2b. After setup drags:', await evalExpr(`({ s1x: document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s1}"]').style.left, s2y: document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s2}"]').style.top })`));

    // Create nested groups: Group B = [S0, S1], then Group A = [Group B, S2]
    await evalExpr(`document.querySelector('[data-testid="layer-row-${s0}"]').click()`);
    await sleep(80);
    await evalExpr(`document.querySelector('[data-testid="layer-row-${s1}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`);
    await sleep(100);
    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Layer').click()`);
    await sleep(100);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /Group Layers|Group Selected/i.test(b.textContent || '')).click()`);
    await sleep(250);

    const groupBId = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="layer-row-group_"]')).map(e => e.getAttribute('data-testid').replace('layer-row-', ''))[0]`);
    await evalExpr(`document.querySelector('[data-testid="layer-row-${s2}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`);
    await sleep(100);
    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Layer').click()`);
    await sleep(100);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /Group Layers|Group Selected/i.test(b.textContent || '')).click()`);
    await sleep(250);
    console.log('3. Nested groups created, Group B:', groupBId);

    // Deselect by clicking empty workspace in canvas-viewport
    const stageCorner = await evalExpr(`(() => { const r = document.querySelector('[data-testid="canvas-viewport"]').getBoundingClientRect(); return { x: Math.round(r.left + 30), y: Math.round(r.top + 30) }; })()`);
    await clickAt(stageCorner.x, stageCorner.y);
    await sleep(150);
    console.log('3b. After deselect multi:', await evalExpr(`Boolean(document.querySelector('[data-testid="multi-transform-overlay"]'))`));

    // TEST A: Select Layer mode -> click S0 on canvas -> selects ONLY S0, dragging moves ONLY S0
    const s0Center = await evalExpr(`(() => { const r = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s0}"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })()`);
    const beforeLayerDrag = await evalExpr(`(() => {
      const e0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s0}"]');
      const e1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s1}"]');
      return { s0x: Math.round(parseFloat(e0.style.left)), s1x: Math.round(parseFloat(e1.style.left)) };
    })()`);
    await drag(s0Center.x, s0Center.y, s0Center.x + 40, s0Center.y);
    const afterLayerMode = await evalExpr(`(() => {
      const box0 = Boolean(document.querySelector('[data-testid="transform-box-${s0}"]'));
      const multi = Boolean(document.querySelector('[data-testid="multi-transform-overlay"]'));
      const e0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s0}"]');
      const e1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s1}"]');
      return { box0, multi, s0x: Math.round(parseFloat(e0.style.left)), s1x: Math.round(parseFloat(e1.style.left)) };
    })()`);
    console.log('4. Select Layer mode result:', JSON.stringify(afterLayerMode));
    if (!afterLayerMode.box0 || afterLayerMode.multi || afterLayerMode.s0x <= beforeLayerDrag.s0x || afterLayerMode.s1x !== beforeLayerDrag.s1x) {
      throw new Error('Select Layer mode failed! ' + JSON.stringify({ beforeLayerDrag, afterLayerMode }));
    }

    // TEST B: Switch to Select Group mode -> deselect -> click S0 -> selects Group B (moves S0 + S1, NOT S2!)
    await evalExpr(`(() => {
      const sel = document.querySelector('[data-testid="select-selection-mode"]');
      sel.value = 'group';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(100);
    await clickAt(stageCorner.x, stageCorner.y);
    await sleep(150);

    const s0NewCenter = await evalExpr(`(() => { const r = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s0}"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })()`);
    const beforeGroupDrag = await evalExpr(`(() => {
      const e0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s0}"]');
      const e1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s1}"]');
      const e2 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s2}"]');
      return {
        s0y: Math.round(parseFloat(e0.style.top)),
        s1y: Math.round(parseFloat(e1.style.top)),
        s2y: Math.round(parseFloat(e2.style.top)),
      };
    })()`);
    await drag(s0NewCenter.x, s0NewCenter.y, s0NewCenter.x, s0NewCenter.y + 45);
    const afterGroupMode = await evalExpr(`(() => {
      const multi = Boolean(document.querySelector('[data-testid="multi-transform-overlay"]'));
      const e0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s0}"]');
      const e1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s1}"]');
      const e2 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${s2}"]');
      return {
        multi,
        s0y: Math.round(parseFloat(e0.style.top)),
        s1y: Math.round(parseFloat(e1.style.top)),
        s2y: Math.round(parseFloat(e2.style.top)),
      };
    })()`);
    console.log('5. Select Group mode (Group B) result:', JSON.stringify(afterGroupMode));
    if (!afterGroupMode.multi || afterGroupMode.s0y <= beforeGroupDrag.s0y || afterGroupMode.s1y <= beforeGroupDrag.s1y || afterGroupMode.s2y !== beforeGroupDrag.s2y) {
      throw new Error('Select Group mode (nested Group B) failed! ' + JSON.stringify({ beforeGroupDrag, afterGroupMode }));
    }

    // TEST C: In Select Group mode, clicking S1 directly in Layers panel still selects ONLY S1
    await evalExpr(`document.querySelector('[data-testid="layer-row-${s1}"]').click()`);
    await sleep(150);
    const layersPanelSingle = await evalExpr(`Boolean(document.querySelector('[data-testid="transform-box-${s1}"]')) && !document.querySelector('[data-testid="multi-transform-overlay"]')`);
    console.log('6. Layers panel direct child select in Group mode:', layersPanelSingle);
    if (!layersPanelSingle) throw new Error('Layers panel click did not select individual child layer!');

    console.log('SELECTION MODE SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('SELECTION MODE SUITE FAILED:', err);
  process.exit(1);
});

