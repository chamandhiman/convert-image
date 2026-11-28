const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9782;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-newproj-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=360,780',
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
  async function clickSelector(selector) {
    const pt = await evalExpr(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!pt) throw new Error(`Missing element: ${selector}`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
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
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    await evalExpr(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const accept = btns.find(b => /accept|agree|got it|ok/i.test(b.textContent || ''));
      if (accept) accept.click();
    })()`);
    await sleep(300);

    await clickSelector('[data-testid="welcome-card-new-project"]');
    await sleep(300);

    const check = await evalExpr(`(() => {
      const modal = document.querySelector('[data-testid="new-project-modal"]');
      const wIn = document.querySelector('[data-testid="input-canvas-width"]');
      const hIn = document.querySelector('[data-testid="input-canvas-height"]');
      const dpiSel = document.querySelector('[data-testid="select-canvas-dpi"]');
      const sub = modal?.querySelector('p');
      const mr = modal?.getBoundingClientRect();
      const wr = wIn?.getBoundingClientRect();
      const hr = hIn?.getBoundingClientRect();
      return {
        hasModal: Boolean(modal),
        hasSubtitle: Boolean(sub),
        modalRect: mr ? { left: Math.round(mr.left), right: Math.round(mr.right), top: Math.round(mr.top), bottom: Math.round(mr.bottom) } : null,
        wRect: wr ? { width: Math.round(wr.width), height: Math.round(wr.height), top: Math.round(wr.top), right: Math.round(wr.right) } : null,
        hRect: hr ? { width: Math.round(hr.width), height: Math.round(hr.height), top: Math.round(hr.top), right: Math.round(hr.right) } : null,
        dpiDefault: dpiSel?.value,
        dpiOptions: dpiSel ? Array.from(dpiSel.options).map(o => ({ value: o.value, text: o.text })) : [],
        wVal: wIn?.value,
        hVal: hIn?.value,
      };
    })()`);
    console.log('Mobile modal check:', JSON.stringify(check));
    if (!check.hasModal || check.hasSubtitle) throw new Error('Modal missing or subtitle still present');
    if (check.modalRect.right > 360 || check.modalRect.bottom > 780) throw new Error('Modal overflows mobile viewport');
    if (check.wRect.width < 40 || check.hRect.width < 40 || Math.abs(check.wRect.top - check.hRect.top) > 5) {
      throw new Error('Width/Height inputs not properly visible/aligned on mobile: ' + JSON.stringify(check));
    }
    if (check.dpiDefault !== '72' || check.dpiOptions.length !== 3) {
      throw new Error('DPI dropdown mismatch: ' + JSON.stringify(check.dpiOptions));
    }

    // Test creating project with 300 DPI
    await evalExpr(`(() => {
      const sel = document.querySelector('[data-testid="select-canvas-dpi"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, '300');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(100);
    await clickSelector('[data-testid="new-project-submit-btn"]');
    await sleep(500);

    const createdStage = await evalExpr(`Boolean(document.querySelector('[data-canvas-stage="true"]'))`);
    console.log('Created project with 300 DPI:', createdStage);
    if (!createdStage) throw new Error('Project creation failed');

    console.log('MOBILE NEW PROJECT MODAL CHECK: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('MOBILE NEW PROJECT MODAL CHECK: FAIL', err);
  process.exit(1);
});

