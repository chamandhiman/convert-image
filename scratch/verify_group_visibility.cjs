const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9792;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-grp-vis-' + Date.now());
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
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    for (let i = 0; i < 30; i++) {
      const ready = await evalExpr(`Boolean(document.querySelector('input[type="file"]'))`);
      if (ready) break;
      await sleep(250);
    }
    await sleep(400);

    async function cdpClick(selector) {
      const pt = await evalExpr(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      if (!pt) throw new Error('Selector not found: ' + selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    }

    // Create a blank white canvas via File > New Project...
    await cdpClick('[data-testid="menu-btn-file"]');
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-file"] button')).find(b => /New/i.test(b.textContent || ''));
      if (!btn) throw new Error('File > New not found');
      btn.click();
    })()`);
    await sleep(250);
    await evalExpr(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const b = btns.find(x => /Create Project|Create Canvas/i.test(x.textContent || ''));
      if (!b) throw new Error('Create Project button not found');
      b.click();
    })()`);
    await sleep(500);

    // 1. Add Rectangle and Ellipse, select both, and group into Group 1
    await cdpClick('[data-testid="menu-btn-layer"]');
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /New Shape Layer/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await sleep(250);

    await cdpClick('[data-testid="menu-btn-layer"]');
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /New Shape Layer/i.test(b.textContent || ''));
      btn.click();
    })()`);
    await sleep(250);

    // Select both shapes in Layers panel (Ctrl+Click) and Group (Ctrl+G)
    const r0 = await evalExpr(`(() => { const r = document.querySelectorAll('[data-layer-locked="false"]')[0].getBoundingClientRect(); return { x: r.left + 120, y: r.top + r.height/2 }; })()`);
    const r1 = await evalExpr(`(() => { const r = document.querySelectorAll('[data-layer-locked="false"]')[1].getBoundingClientRect(); return { x: r.left + 120, y: r.top + r.height/2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r0.x, y: r0.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r0.x, y: r0.y, button: 'left', clickCount: 1 });
    await sleep(100);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r1.x, y: r1.y, button: 'left', clickCount: 1, modifiers: 2 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r1.x, y: r1.y, button: 'left', clickCount: 1, modifiers: 2 });
    await sleep(150);
    await cdpClick('[data-testid="menu-btn-layer"]');
    await sleep(150);
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="dropdown-menu-layer"] button')).find(b => /Group/i.test(b.textContent || ''));
      if (!btn || btn.disabled) throw new Error('Group Layers button missing or disabled');
      btn.click();
    })()`);
    await sleep(300);

    const initialSetup = await evalExpr(`(() => {
      const stage = document.querySelector('[data-canvas-stage="true"]');
      const stageLayers = stage ? stage.querySelectorAll('[data-layer-id]').length : 0;
      const panelRows = Array.from(document.querySelectorAll('[data-layer-hidden]')).map(r => ({
        hidden: r.getAttribute('data-layer-hidden'),
        text: r.textContent.trim().slice(0, 25),
      }));
      return { stageLayers, panelRows };
    })()`);
    console.log('1. Initial Group 1 setup:', JSON.stringify(initialSetup));
    if (initialSetup.stageLayers < 3) throw new Error('Expected >= 3 rendered stage layers (Background + 2 shapes)');

    // 2. Hide Group 1 via its eye icon
    await evalExpr(`(() => {
      const grpRow = Array.from(document.querySelectorAll('[data-layer-hidden]')).find(r => /Group/i.test(r.textContent || ''));
      if (!grpRow) throw new Error('Group row not found');
      const eye = grpRow.querySelector('button[title*="Hide Group"], button[title*="Show Group"]');
      eye.click();
    })()`);
    await sleep(250);

    const afterHideGroup = await evalExpr(`(() => {
      const stage = document.querySelector('[data-canvas-stage="true"]');
      const stageLayers = Array.from(stage.querySelectorAll('[data-layer-id]')).map(el => el.getAttribute('data-layer-id'));
      const panelRows = Array.from(document.querySelectorAll('[data-layer-hidden]')).map(r => ({
        hidden: r.getAttribute('data-layer-hidden'),
        text: r.textContent.trim().slice(0, 25),
      }));
      return { stageLayers, panelRows };
    })()`);
    console.log('2-3. After hiding Group 1:', JSON.stringify(afterHideGroup));
    if (afterHideGroup.stageLayers.length !== 1 || afterHideGroup.stageLayers[0] !== 'background') {
      throw new Error('Child shapes still rendered on canvas when Group 1 was hidden: ' + JSON.stringify(afterHideGroup.stageLayers));
    }
    const childHiddenFlags = afterHideGroup.panelRows.filter(r => !/Group|Background/i.test(r.text)).map(r => r.hidden);
    if (childHiddenFlags.some(h => h !== 'false')) {
      throw new Error('Child individual hidden flags were overwritten!');
    }

    // 4. Show Group 1 again -> both shapes return
    await evalExpr(`(() => {
      const grpRow = Array.from(document.querySelectorAll('[data-layer-hidden]')).find(r => /Group/i.test(r.textContent || ''));
      const eye = grpRow.querySelector('button[title*="Show Group"], button[title*="Hide Group"]');
      eye.click();
    })()`);
    await sleep(250);
    const afterShowGroup = await evalExpr(`document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]').length`);
    console.log('4-5. After showing Group 1, stage layer count:', afterShowGroup);
    if (afterShowGroup < 3) throw new Error('Shapes did not return when Group 1 was shown');

    // 6-7. Hide only first child shape, then hide Group 1, then show Group 1 -> first child stays hidden, second child appears!
    await evalExpr(`(() => {
      const childRow = Array.from(document.querySelectorAll('[data-layer-hidden]')).find(r => !/Group|Background/i.test(r.textContent || ''));
      const eye = childRow.querySelector('button[title*="Hide"], button[title*="Show"]');
      eye.click();
    })()`);
    await sleep(150);
    // Hide Group 1
    await evalExpr(`(() => {
      const grpRow = Array.from(document.querySelectorAll('[data-layer-hidden]')).find(r => /Group/i.test(r.textContent || ''));
      grpRow.querySelector('button[title*="Hide"], button[title*="Show"]').click();
    })()`);
    await sleep(150);
    const whileGrpHidden = await evalExpr(`document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]').length`);
    // Show Group 1
    await evalExpr(`(() => {
      const grpRow = Array.from(document.querySelectorAll('[data-layer-hidden]')).find(r => /Group/i.test(r.textContent || ''));
      grpRow.querySelector('button[title*="Hide"], button[title*="Show"]').click();
    })()`);
    await sleep(200);
    const afterRestoreMixed = await evalExpr(`document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]').length`);
    console.log('6-7. Mixed child visibility (while hidden:', whileGrpHidden, ', after restore:', afterRestoreMixed, ')');
    if (whileGrpHidden !== 1 || afterRestoreMixed !== 3) {
      throw new Error('Mixed child visibility restoration failed');
    }

    // 8. Undo & Redo group visibility
    await evalExpr(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
    await sleep(200);
    const afterUndo = await evalExpr(`document.querySelectorAll('[data-canvas-stage="true"] [data-layer-id]').length`);
    console.log('8. After Ctrl+Z undo group show:', afterUndo);
    if (afterUndo !== 1) throw new Error('Undo group visibility failed');

    console.log('GROUP VISIBILITY SUITE: PASS');
  } finally {
    try { ws?.close(); } catch { }
    try { edgeProcess.kill(); } catch { }
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('GROUP VISIBILITY SUITE: FAIL', err);
  process.exit(1);
});

