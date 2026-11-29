const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9798;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-grpmove-' + Date.now());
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
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x2, y: y2 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
    await sleep(200);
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

    // Create 500x500 blank document
    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'File').click()`);
    await sleep(150);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-file"] button')).find(b => /New/i.test(b.textContent || '')).click()`);
    await sleep(200);
    await evalExpr(`Array.from(document.querySelectorAll('button')).find(b => /Create Project|Create Canvas/i.test(b.textContent || '')).click()`);
    await sleep(500);

    // Add 3 layers: Shape 1, Shape 2, Text 1
    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Layer').click()`);
    await sleep(100);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /Shape/i.test(b.textContent || '')).click()`);
    await sleep(200);

    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Layer').click()`);
    await sleep(100);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /Shape/i.test(b.textContent || '')).click()`);
    await sleep(200);

    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'Layer').click()`);
    await sleep(100);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /Shape/i.test(b.textContent || '')).click()`);
    await sleep(300);

    // Group the 2 shape layers into Group 1
    const layerIds = await evalExpr(`(() => {
      const els = Array.from(document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]:not([data-layer-id="background"])'));
      return els.map((el) => el.getAttribute('data-layer-id'));
    })()`);
    console.log('1. Created layers:', layerIds);
    if (layerIds.length < 3) throw new Error('Expected 3 non-bg layers');

    // Select first two layers in Layers panel (Ctrl+Click) and Group them (Ctrl+G)
    await evalExpr(`document.querySelector('[data-testid="layer-row-${layerIds[0]}"]').click()`);
    await sleep(100);
    await evalExpr(`document.querySelector('[data-testid="layer-row-${layerIds[1]}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))`);
    await sleep(150);
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', ctrlKey: true, bubbles: true }))`);
    await sleep(300);

    // Check which layers are inside the group (by checking parentId / indentation or reading window state)
    // Verify MultiTransformOverlay is rendered around the group's children (and not 500x500!)
    const beforeDrag = await evalExpr(`(() => {
      const box = document.querySelector('[data-testid="multi-transform-overlay"]');
      const l0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[0]}"]');
      const l1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[1]}"]');
      const l2 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[2]}"]');
      const br = box.getBoundingClientRect();
      return {
        hasMultiBox: Boolean(box),
        boxW: Math.round(br.width),
        boxH: Math.round(br.height),
        cx: Math.round(br.left + br.width / 2),
        cy: Math.round(br.top + br.height / 2),
        l0: { x: Math.round(parseFloat(l0.style.left)), y: Math.round(parseFloat(l0.style.top)) },
        l1: { x: Math.round(parseFloat(l1.style.left)), y: Math.round(parseFloat(l1.style.top)) },
        l2: { x: Math.round(parseFloat(l2.style.left)), y: Math.round(parseFloat(l2.style.top)) },
      };
    })()`);
    console.log('2. Before Group Drag:', JSON.stringify(beforeDrag));
    if (!beforeDrag.hasMultiBox) throw new Error('MultiTransformOverlay did not render for selected group!');

    // Drag inside group bounding box by (+60, +45)
    await drag(beforeDrag.cx, beforeDrag.cy, beforeDrag.cx + 60, beforeDrag.cy + 45);
    await sleep(200);

    const afterDrag = await evalExpr(`(() => {
      const box = document.querySelector('[data-testid="multi-transform-overlay"]');
      const l0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[0]}"]');
      const l1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[1]}"]');
      const l2 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[2]}"]');
      const br = box ? box.getBoundingClientRect() : null;
      return {
        hasBox: Boolean(box),
        cx: br ? Math.round(br.left + br.width / 2) : null,
        cy: br ? Math.round(br.top + br.height / 2) : null,
        l0: { x: Math.round(parseFloat(l0.style.left)), y: Math.round(parseFloat(l0.style.top)) },
        l1: { x: Math.round(parseFloat(l1.style.left)), y: Math.round(parseFloat(l1.style.top)) },
        l2: { x: Math.round(parseFloat(l2.style.left)), y: Math.round(parseFloat(l2.style.top)) },
      };
    })()`);
    console.log('3. After Group Drag:', JSON.stringify(afterDrag));

    const d0x = afterDrag.l0.x - beforeDrag.l0.x;
    const d0y = afterDrag.l0.y - beforeDrag.l0.y;
    const d1x = afterDrag.l1.x - beforeDrag.l1.x;
    const d1y = afterDrag.l1.y - beforeDrag.l1.y;
    if (Math.abs(d0x - d1x) > 2 || Math.abs(d0y - d1y) > 2 || d0x < 40 || d0y < 30) {
      throw new Error(`Children did not move together! l0 delta=(${d0x},${d0y}), l1 delta=(${d1x},${d1y})`);
    }
    if (afterDrag.l2.x !== beforeDrag.l2.x || afterDrag.l2.y !== beforeDrag.l2.y) {
      throw new Error('Unrelated layer outside group moved unexpectedly!');
    }

    // Resize Group via SE handle (+30, +20)
    const seHandle = await evalExpr(`(() => { const r = document.querySelector('[data-testid="transform-handle-se"]').getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
    await drag(seHandle.x, seHandle.y, seHandle.x + 30, seHandle.y + 20);
    await sleep(200);
    const afterResize = await evalExpr(`(() => {
      const l0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[0]}"]');
      const l1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[1]}"]');
      return {
        w0: Math.round(parseFloat(l0.style.width)),
        w1: Math.round(parseFloat(l1.style.width)),
      };
    })()`);
    console.log('3b. After Group Resize:', JSON.stringify(afterResize));
    if (afterResize.w0 <= 220 || afterResize.w1 <= 220) {
      throw new Error('Group resize did not scale children!');
    }

    // Undo resize, then Undo move -> restores both children
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(200);
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(300);
    const afterUndo = await evalExpr(`(() => {
      const l0 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[0]}"]');
      const l1 = document.querySelector('[data-canvas-stage="true"] [data-layer-id="${layerIds[1]}"]');
      return {
        l0: { x: Math.round(parseFloat(l0.style.left)), y: Math.round(parseFloat(l0.style.top)) },
        l1: { x: Math.round(parseFloat(l1.style.left)), y: Math.round(parseFloat(l1.style.top)) },
      };
    })()`);
    console.log('4. After Undo:', JSON.stringify(afterUndo));
    if (afterUndo.l0.x !== beforeDrag.l0.x || afterUndo.l1.x !== beforeDrag.l1.x) {
      throw new Error('Undo did not restore all group children!');
    }

    console.log('GROUP MOVE SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('GROUP MOVE SUITE FAILED:', err);
  process.exit(1);
});

