const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9797;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-imgmenu-' + Date.now());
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

    // Create a document so hasImage = true
    await evalExpr(`Array.from(document.querySelectorAll('header button')).find(b => b.textContent.trim() === 'File').click()`);
    await sleep(150);
    await evalExpr(`Array.from(document.querySelectorAll('[data-testid="dropdown-menu-file"] button')).find(b => /New/i.test(b.textContent || '')).click()`);
    await sleep(200);
    await evalExpr(`Array.from(document.querySelectorAll('button')).find(b => /Create Project|Create Canvas/i.test(b.textContent || '')).click()`);
    await sleep(500);

    // 1. Open Image menu and verify exact 14 children (11 items + 3 dividers) and zero headings
    await evalExpr(`document.querySelector('[data-testid="menu-btn-image"]').click()`);
    await sleep(200);

    const structure = await evalExpr(`(() => {
      const menu = document.querySelector('[data-testid="dropdown-menu-image"]');
      const headers = menu.querySelectorAll('[data-category-header]');
      const children = Array.from(menu.children).map((el) => {
        if (el.tagName === 'DIV' && !el.querySelector('button')) return 'DIVIDER';
        const btn = el.tagName === 'BUTTON' ? el : el.querySelector('button');
        return btn ? btn.textContent.replace(/\\s+/g, ' ').trim() : el.textContent.trim();
      });
      const btnBg = getComputedStyle(document.querySelector('[data-testid="menu-btn-image"]')).backgroundColor;
      return { headerCount: headers.length, childCount: children.length, children, btnBg };
    })()`);
    console.log('1. Image menu structure:', JSON.stringify(structure));
    if (structure.headerCount !== 0) throw new Error('Section headings still present in Image menu!');
    if (structure.childCount !== 14) throw new Error('Expected exactly 14 entries (11 items + 3 dividers), got ' + structure.childCount);

    const expectedOrder = [
      'Mode',
      'Bit Depth',
      'DIVIDER',
      'Brightness / Contrast...',
      'Hue / Saturation...',
      'Grayscale',
      'Invert',
      'DIVIDER',
      'Image Size...Ctrl+Alt+I',
      'Canvas Size...Ctrl+Alt+C',
      'Canvas Background...',
      'Trim...',
      'DIVIDER',
      'Transform',
    ];
    for (let i = 0; i < expectedOrder.length; i++) {
      if (structure.children[i].replace(/\s+/g, '') !== expectedOrder[i].replace(/\s+/g, '')) {
        throw new Error(`Mismatch at index ${i}: expected "${expectedOrder[i]}", got "${structure.children[i]}"`);
      }
    }

    // 2. Test Mode, Bit Depth, Transform submenus
    await evalExpr(`document.querySelector('[data-testid="menu-image-mode"]').click()`);
    await sleep(100);
    const modeSub = await evalExpr(`document.querySelector('[data-testid="submenu-image-mode"]')?.textContent?.trim()`);
    if (modeSub !== 'RGB') throw new Error('Mode submenu failed: ' + modeSub);

    await evalExpr(`document.querySelector('[data-testid="menu-image-bit-depth"]').click()`);
    await sleep(100);
    const depthSub = await evalExpr(`document.querySelector('[data-testid="submenu-image-bit-depth"]')?.textContent?.trim()`);
    if (depthSub !== '8 Bits/Channel') throw new Error('Bit Depth submenu failed: ' + depthSub);

    await evalExpr(`document.querySelector('[data-testid="menu-image-transform-parent"]').click()`);
    await sleep(100);
    const transSub = await evalExpr(`Boolean(document.querySelector('[data-testid="submenu-image-transform"] [data-testid="menu-image-transform"]'))`);
    if (!transSub) throw new Error('Transform submenu missing Free Transform!');

    // 3. Test Image Size modal trigger from simplified Image menu
    await evalExpr(`document.querySelector('[data-testid="menu-image-resize"]').click()`);
    await sleep(200);
    const resizeOpened = await evalExpr(`Boolean(document.querySelector('[data-testid="modal-image-resize"]'))`);
    if (!resizeOpened) throw new Error('Image Size modal did not open from Image menu!');
    await evalExpr(`document.querySelector('[data-testid="btn-close-resize-modal"]').click()`);
    await sleep(150);

    // 4. Test Brightness / Contrast dialog trigger
    await evalExpr(`document.querySelector('[data-testid="menu-btn-image"]').click()`);
    await sleep(150);
    await evalExpr(`document.querySelector('[data-testid="menu-image-adj-brightness"]').click()`);
    await sleep(200);
    const adjOpened = await evalExpr(`Boolean(document.querySelector('[data-testid="floating-adjustment-dialog"]') || document.body.textContent.includes('Brightness'))`);
    if (!adjOpened) throw new Error('Brightness / Contrast dialog did not open!');

    console.log('IMAGE MENU SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('IMAGE MENU SUITE FAILED:', err);
  process.exit(1);
});

