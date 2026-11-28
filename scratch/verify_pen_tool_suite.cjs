const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9775;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-pen-' + Date.now());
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

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`CDP Timeout: ${method}`));
      }, 25000);
      const handler = (evt) => {
        try {
          const res = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
          if (res.id === id) {
            clearTimeout(timer);
            ws.removeEventListener('message', handler);
            if (res.error) reject(res.error);
            else resolve(res.result);
          }
        } catch { }
      };
      ws.addEventListener('message', handler);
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
    for (let i = 1; i <= 8; i++) {
      const t = i / 8;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, buttons: 1 });
      await sleep(15);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
  }

  async function selectFlyoutTool(slotId, toolId) {
    const c = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="corner-trigger-${slotId}"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!c) throw new Error(`Missing flyout trigger ${slotId}`);
    await clickAt(c.x, c.y);
    await sleep(200);
    const btn = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="tool-${toolId}"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!btn) throw new Error(`Missing tool ${toolId}`);
    await clickAt(btn.x, btn.y);
    await sleep(200);
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        const targets = await resp.json();
        const pageTarget = targets.find((t) => t.type === 'page');
        if (pageTarget?.webSocketDebuggerUrl) {
          wsUrl = pageTarget.webSocketDebuggerUrl;
          break;
        }
      } catch { }
      await sleep(250);
    }
    if (!wsUrl) throw new Error('Could not connect to Edge CDP');

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    // Load canvas via sample photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    if (!fileInput?.nodeId) throw new Error('File input not found');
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

    // TEST A: Pen Tool 4 sharp points + close path + verify no '+' cursor while drawing
    await selectFlyoutTool('slot-pen', 'pen');
    const p1 = { x: stage.left + stage.width * 0.25, y: stage.top + stage.height * 0.25 };
    const p2 = { x: stage.left + stage.width * 0.75, y: stage.top + stage.height * 0.25 };
    const p3 = { x: stage.left + stage.width * 0.75, y: stage.top + stage.height * 0.75 };
    const p4 = { x: stage.left + stage.width * 0.25, y: stage.top + stage.height * 0.75 };

    await clickAt(p1.x, p1.y);
    await sleep(100);
    await clickAt(p2.x, p2.y);
    await sleep(100);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (p1.x + p2.x) / 2, y: p1.y });
    await sleep(100);
    const hoverWhileDrawing = await evalExpr(`document.querySelector('[data-testid="vector-path-overlay"]')?.getAttribute('data-hovermode')`);
    await clickAt(p3.x, p3.y);
    await sleep(100);
    await clickAt(p4.x, p4.y);
    await sleep(100);
    await clickAt(p1.x, p1.y); // Close path
    await sleep(300);

    const testA = await evalExpr(`(() => ({
      anchors: document.querySelectorAll('[data-testid^="anchor-node-"]').length,
      editing: document.querySelector('[data-testid="vector-path-overlay"]')?.getAttribute('data-editing'),
    }))()`);
    console.log('TEST A (Create & Close Path): hoverWhileDrawing=' + hoverWhileDrawing, JSON.stringify(testA));

    // TEST B: Add Anchor Point Tool on top straight segment
    await selectFlyoutTool('slot-pen', 'add-anchor-point');
    await clickAt((p1.x + p2.x) / 2, p1.y);
    await sleep(250);
    const testB = await evalExpr(`document.querySelectorAll('[data-testid^="anchor-node-"]').length`);
    console.log('TEST B (Add Anchor): anchors=' + testB);

    // TEST B2: Hover & Move newly added anchor while still in Add Anchor Point Tool
    const addedPt = await evalExpr(`(() => {
      const pts = document.querySelectorAll('[data-testid^="anchor-node-"]');
      if (pts.length < 5) return null;
      const r = pts[1].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    let hoverOnAdded = null;
    let movedAddedDelta = 0;
    if (addedPt) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: addedPt.x, y: addedPt.y });
      await sleep(150);
      hoverOnAdded = await evalExpr(`document.querySelector('[data-hovermode]')?.getAttribute('data-hovermode')`);
      const stageCursor = await evalExpr(`document.querySelector('[data-canvas-stage="true"]')?.style.cursor?.slice(0, 120)`);
      const allPtsBefore = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="anchor-node-"]')).map(el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })`);
      await dragFromTo(addedPt.x, addedPt.y, addedPt.x + 25, addedPt.y - 20);
      await sleep(250);
      const allPtsAfter = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="anchor-node-"]')).map(el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })`);
      console.log('DEBUG B2:', JSON.stringify({ hoverOnAdded, stageCursor, allPtsBefore, allPtsAfter }));
      const afterMove = allPtsAfter[1];
      if (afterMove && afterMove.x !== undefined) {
        movedAddedDelta = Math.hypot(afterMove.x - addedPt.x, afterMove.y - addedPt.y);
      }
    }
    console.log('TEST B2 (Move Added Anchor in Add Tool): hoverMode=' + hoverOnAdded + ' movedDelta=' + movedAddedDelta.toFixed(1));

    // TEST C: Delete Anchor Point Tool on newly added anchor (index 1)
    await selectFlyoutTool('slot-pen', 'delete-anchor-point');
    const newAnchorPos = await evalExpr(`(() => {
      const pts = document.querySelectorAll('[data-testid^="anchor-node-"]');
      if (pts.length < 5) return null;
      const r = pts[1].getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (newAnchorPos) await clickAt(newAnchorPos.x, newAnchorPos.y);
    await sleep(250);
    const testC = await evalExpr(`document.querySelectorAll('[data-testid^="anchor-node-"]').length`);
    console.log('TEST C (Delete Anchor): anchors=' + testC);

    // TEST D: Convert Point Tool (drag sharp corner -> smooth Bezier handles, then click -> sharp corner)
    await selectFlyoutTool('slot-pen', 'convert-point');
    const a0 = await evalExpr(`(() => {
      const pt = document.querySelector('[data-testid^="anchor-node-"]');
      if (!pt) return null;
      const r = pt.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await dragFromTo(a0.x, a0.y, a0.x + 50, a0.y - 30);
    await sleep(250);
    const handlesAfterDrag = await evalExpr(`document.querySelectorAll('[data-testid="bezier-handle-cp1"], [data-testid="bezier-handle-cp2"]').length`);
    await clickAt(a0.x, a0.y);
    await sleep(250);
    const handlesAfterClick = await evalExpr(`document.querySelectorAll('[data-testid="bezier-handle-cp1"], [data-testid="bezier-handle-cp2"]').length`);
    console.log('TEST D (Convert Point): handlesAfterDrag=' + handlesAfterDrag + ' handlesAfterClick=' + handlesAfterClick);

    // TEST F: Direct Selection Tool (move individual anchor without moving others)
    await selectFlyoutTool('slot-direct-selection', 'direct-selection');
    const beforeAnchor1 = await evalExpr(`(() => {
      const pts = document.querySelectorAll('[data-testid^="anchor-node-"]');
      const r0 = pts[0].getBoundingClientRect();
      const r1 = pts[1].getBoundingClientRect();
      return { a0x: r0.left, a1x: r1.left };
    })()`);
    await dragFromTo(a0.x, a0.y, a0.x - 30, a0.y - 20);
    await sleep(250);
    const afterAnchor1 = await evalExpr(`(() => {
      const pts = document.querySelectorAll('[data-testid^="anchor-node-"]');
      const r0 = pts[0].getBoundingClientRect();
      const r1 = pts[1].getBoundingClientRect();
      return { a0x: r0.left, a1x: r1.left };
    })()`);
    console.log('TEST F (Direct Selection): before=' + JSON.stringify(beforeAnchor1) + ' after=' + JSON.stringify(afterAnchor1));

    // TEST G: Left main menu remembers selected sub-tool icon for every multi-tool slot
    await selectFlyoutTool('slot-pen', 'add-anchor-point');
    await selectFlyoutTool('slot-shape', 'circle');
    const moveBtn = await evalExpr(`(() => {
      const el = document.querySelector('[data-testid="tool-move"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (moveBtn) await clickAt(moveBtn.x, moveBtn.y);
    await sleep(150);
    const rememberedSlots = await evalExpr(`(() => ({
      penSlotTool: document.querySelector('[data-testid="left-tool-panel"] [data-testid="tool-add-anchor-point"]')?.getAttribute('data-tool-id'),
      shapeSlotTool: document.querySelector('[data-testid="left-tool-panel"] [data-testid="tool-circle"]')?.getAttribute('data-tool-id'),
    }))()`);
    console.log('TEST G (Remembered Slot Icons):', JSON.stringify(rememberedSlots));

    const allPassed =
      hoverWhileDrawing === 'pen' &&
      testA.anchors === 4 &&
      testA.editing === 'true' &&
      testB === 5 &&
      hoverOnAdded === 'move-anchor' &&
      movedAddedDelta > 15 &&
      testC === 4 &&
      handlesAfterDrag >= 2 &&
      handlesAfterClick === 0 &&
      Math.abs(afterAnchor1.a0x - beforeAnchor1.a0x) > 10 &&
      Math.abs(afterAnchor1.a1x - beforeAnchor1.a1x) < 2 &&
      rememberedSlots.penSlotTool === 'add-anchor-point' &&
      rememberedSlots.shapeSlotTool === 'circle';

    console.log('\nPEN TOOL SUITE:', allPassed ? 'PASS' : 'FAIL');
    if (!allPassed) process.exitCode = 1;
  } finally {
    try { ws?.close(); } catch { }
    try { edgeProcess.kill(); } catch { }
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
