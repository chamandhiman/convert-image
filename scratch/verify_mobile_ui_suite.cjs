const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9786;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-mobile-ui-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=390,844',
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
  async function tapAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async function tapSelector(selector) {
    const pt = await evalExpr(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!pt) throw new Error(`Missing element: ${selector}`);
    await tapAt(pt.x, pt.y);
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
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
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

    // Load canvas via sample photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    // 1. Verify compact mobile header: hamburger + logo + + + 3-dot, desktop menus hidden
    const headerCheck = await evalExpr(`(() => {
      const hdr = document.querySelector('[data-testid="application-menu-bar"]');
      const menusTrack = hdr?.querySelector('nav');
      const ham = document.querySelector('[data-testid="hamburger-menu-btn"]');
      const more = document.querySelector('[data-testid="mobile-workspace-menu-btn"]');
      const plus = document.querySelector('[data-testid="mobile-new-doc-btn"]');
      return {
        headerH: hdr?.getBoundingClientRect().height,
        desktopNavHidden: menusTrack ? getComputedStyle(menusTrack).display === 'none' : true,
        hasHam: Boolean(ham),
        hasMore: Boolean(more),
        hasPlus: Boolean(plus),
      };
    })()`);
    console.log('1. Compact mobile header:', JSON.stringify(headerCheck));
    if (!headerCheck.desktopNavHidden || !headerCheck.hasHam || !headerCheck.hasMore || !headerCheck.hasPlus || headerCheck.headerH > 54) {
      throw new Error('Mobile header not compact/reorganized: ' + JSON.stringify(headerCheck));
    }

    // 2 & 3 & 4. Hamburger opens main editor menu; open File, Edit, Layer, Type submenus & execute command
    await tapSelector('[data-testid="hamburger-menu-btn"]');
    await sleep(200);
    const rootCats = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="mobile-menu-cat-"]')).map(el => el.getAttribute('data-testid'))`);
    console.log('2. Hamburger root categories:', rootCats.length);
    if (rootCats.length !== 9) throw new Error('Expected 9 editor menu categories, got ' + rootCats.length);

    for (const cat of ['file', 'edit', 'type', 'layer']) {
      await tapSelector(`[data-testid="mobile-menu-cat-${cat}"]`);
      await sleep(120);
      const hasBack = await evalExpr(`Boolean(document.querySelector('[data-testid="mobile-menu-back-btn"]'))`);
      if (!hasBack) throw new Error(`Missing Back button in ${cat} submenu`);
      if (cat === 'layer') {
        // Execute New Text Layer command from Layer submenu
        await tapSelector('[data-testid="mobile-submenu-layer-new-text"]');
        await sleep(250);
        break;
      }
      await tapSelector('[data-testid="mobile-menu-back-btn"]');
      await sleep(120);
    }
    const menuClosedAfterCmd = await evalExpr(`!document.querySelector('[data-testid="mobile-editor-menu-drawer"]')`);
    const textLayerAdded = await evalExpr(`Boolean(document.querySelector('[data-layer-type="text"], [data-testid="text-draft-container"]'))`);
    console.log('3. Executed Layer->New Text Layer:', { menuClosedAfterCmd, textLayerAdded });
    if (!menuClosedAfterCmd || !textLayerAdded) throw new Error('Menu command did not execute or close drawer');

    // 5, 6, 7, 8. Three-dot menu -> Zoom, Theme, Fit Canvas
    await tapSelector('[data-testid="mobile-workspace-menu-btn"]');
    await sleep(200);
    const hasWsMenu = await evalExpr(`Boolean(document.querySelector('[data-testid="mobile-workspace-menu"]'))`);
    if (!hasWsMenu) throw new Error('Three-dot workspace menu did not open');

    await tapSelector('[data-testid="mobile-ws-zoom-150"]');
    await sleep(150);
    await tapSelector('[data-testid="mobile-workspace-menu-btn"]');
    await sleep(150);
    const zoomText = await evalExpr(`document.querySelector('[data-testid="mobile-ws-zoom-value"]')?.textContent`);
    console.log('4. Mobile 3-dot zoom:', zoomText);
    if (zoomText !== '150%') throw new Error('Expected 150% zoom, got ' + zoomText);

    await tapSelector('[data-testid="mobile-ws-theme"]');
    await sleep(150);
    await tapSelector('[data-testid="mobile-workspace-menu-btn"]');
    await sleep(150);
    await tapSelector('[data-testid="mobile-ws-fit"]');
    await sleep(150);

    // 11, 12, 13, 14. Open Layers, Properties, History mobile sheet & dismiss
    await tapSelector('[data-testid="mobile-panel-btn-layers"]');
    await sleep(200);
    const layersOpen = await evalExpr(`getComputedStyle(document.querySelector('[data-testid="right-workspace"]')).display !== 'none'`);
    if (!layersOpen) throw new Error('Mobile Layers panel did not open');

    await tapSelector('[data-testid="mobile-panel-btn-properties"]');
    await sleep(200);
    await tapSelector('[data-testid="mobile-panel-btn-history"]');
    await sleep(200);
    // Dismiss panel
    await tapSelector('[data-testid="mobile-panel-btn-history"]');
    await sleep(200);
    const panelClosed = await evalExpr(`getComputedStyle(document.querySelector('[data-testid="right-workspace"]')).display === 'none'`);
    console.log('5. Mobile Layers/Properties/History sheet toggle:', { layersOpen, panelClosed });
    if (!panelClosed) throw new Error('Mobile panel did not dismiss cleanly');

    // 14b. Verify bottom bar icon-only panels do NOT overlap filename & have no text labels
    const bottomGeom = await evalExpr(`(() => {
      const fn = document.querySelector('[data-testid="mobile-doc-filename"], [data-testid="mobile-doc-switcher-btn"]');
      const lBtn = document.querySelector('[data-testid="mobile-panel-btn-layers"]');
      const pBtn = document.querySelector('[data-testid="mobile-panel-btn-properties"]');
      const hBtn = document.querySelector('[data-testid="mobile-panel-btn-history"]');
      const fr = fn?.getBoundingClientRect();
      const lr = lBtn?.getBoundingClientRect();
      return {
        fnRight: fr?.right,
        layersLeft: lr?.left,
        noOverlap: fr && lr ? fr.right <= lr.left + 1 : false,
        iconOnly: (lBtn?.textContent || '').trim() === '' && (pBtn?.textContent || '').trim() === '' && (hBtn?.textContent || '').trim() === '',
      };
    })()`);
    console.log('5b. Bottom bar icon-only & no overlap:', JSON.stringify(bottomGeom));
    if (!bottomGeom.noOverlap || !bottomGeom.iconOnly) {
      throw new Error('Bottom bar overlap or text label present: ' + JSON.stringify(bottomGeom));
    }

    // 15. Tap + and create a 2nd document -> verify multi-document switcher dropdown
    await tapSelector('[data-testid="mobile-new-doc-btn"]');
    await sleep(200);
    const modalOpen = await evalExpr(`Boolean(document.querySelector('[data-testid="new-canvas-modal"], [role="dialog"]'))`);
    console.log('6. Mobile + New Project modal:', modalOpen);
    if (!modalOpen) throw new Error('New Project modal did not open on + tap');

    // Create the 2nd document
    await evalExpr(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const createBtn = btns.find(b => /Create Project/i.test(b.textContent || ''));
      if (createBtn) createBtn.click();
    })()`);
    await sleep(400);

    await tapSelector('[data-testid="mobile-doc-switcher-btn"]');
    await sleep(200);
    const docOpts = await evalExpr(`Array.from(document.querySelectorAll('[data-testid^="mobile-doc-option-"]')).map(el => el.textContent?.trim())`);
    console.log('7. Multi-document switcher options:', JSON.stringify(docOpts));
    if (docOpts.length < 2) throw new Error('Expected >= 2 documents in mobile switcher, got ' + JSON.stringify(docOpts));

    // Switch back to first document
    await tapSelector('[data-testid^="mobile-doc-option-"]');
    await sleep(200);

    // 16. Verify Download in top-right 3-dot menu
    await tapSelector('[data-testid="mobile-workspace-menu-btn"]');
    await sleep(150);
    const dlTop = await evalExpr(`document.querySelector('[data-testid="mobile-ws-export"]')?.textContent?.trim()`);
    console.log('8. Download in 3-dot menu:', dlTop);
    if (!dlTop?.includes('Download')) throw new Error('Download missing from 3-dot menu');

    console.log('MOBILE UI SUITE: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('MOBILE UI SUITE: FAIL', err);
  process.exit(1);
});

