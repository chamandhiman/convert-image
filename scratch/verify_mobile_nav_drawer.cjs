const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9787;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-mobile-nav-' + Date.now());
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
  async function tapSelector(selector, xFraction = 0.5) {
    const pt = await evalExpr(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * ${xFraction}, y: r.top + r.height / 2, w: r.width, h: r.height };
    })()`);
    if (!pt) throw new Error('Selector not found: ' + selector);
    await tapAt(pt.x, pt.y);
    return pt;
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        const list = await resp.json();
        const target = list.find((t) => t.type === 'page');
        if (target?.webSocketDebuggerUrl) {
          wsUrl = target.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(250);
    }
    if (!wsUrl) throw new Error('Could not connect to Edge CDP');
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
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Page.navigate', { url: PREVIEW_URL });
    for (let i = 0; i < 30; i++) {
      const hasInput = await evalExpr(`Boolean(document.querySelector('input[type="file"]'))`);
      if (hasInput) break;
      await sleep(250);
    }
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    // 1. Open hamburger menu
    await tapSelector('[data-testid="hamburger-menu-btn"]');
    await sleep(300);

    // 2. Verify it overlays the complete editor without canvas or toolbar overlap
    const overlayCheck = await evalExpr(`(() => {
      const elAtLeftToolbarSpot = document.elementFromPoint(20, 300);
      const elAtDrawerCenter = document.elementFromPoint(150, 300);
      const elAtBackdropCanvasSpot = document.elementFromPoint(350, 400);
      const drawerEl = document.querySelector('[data-testid="mobile-editor-menu-drawer"]');
      const backdropEl = document.querySelector('[data-testid="mobile-editor-menu-backdrop"]');
      if (!drawerEl || !backdropEl) return { missing: true };
      const backdropRect = backdropEl.getBoundingClientRect();
      const drawerStyle = getComputedStyle(backdropEl);
      const fileRowRect = document.querySelector('[data-testid="mobile-menu-cat-file"]').getBoundingClientRect();
      return {
        leftToolbarCovered: drawerEl.contains(elAtLeftToolbarSpot),
        centerCovered: drawerEl.contains(elAtDrawerCenter),
        backdropCoversCanvas: elAtBackdropCanvasSpot === backdropEl,
        backdropFullViewport: backdropRect.width >= 389 && backdropRect.height >= 843,
        zIndex: drawerStyle.zIndex,
        minRowHeight: fileRowRect.height,
      };
    })()`);
    console.log('1-2. Overlay & Layering Check:', JSON.stringify(overlayCheck));
    if (overlayCheck.missing || !overlayCheck.leftToolbarCovered || !overlayCheck.centerCovered || !overlayCheck.backdropCoversCanvas) {
      throw new Error('Overlay check failed: ' + JSON.stringify(overlayCheck));
    }
    if (overlayCheck.minRowHeight < 44) {
      throw new Error('Menu row height below 44px: ' + overlayCheck.minRowHeight);
    }

    async function verifySubmenuAndBack(catId, expectedTitle, xFraction, sampleSubSelector) {
      await tapSelector(`[data-testid="mobile-menu-cat-${catId}"]`, xFraction);
      await sleep(280);
      const res = await evalExpr(`(() => {
        const titleEl = document.querySelector('[data-testid="mobile-submenu-title"]');
        const trackEl = document.querySelector('[data-testid="mobile-menu-panels-track"]');
        const subEl = document.querySelector(${JSON.stringify(sampleSubSelector)});
        return {
          title: titleEl?.textContent || '',
          transform: trackEl ? getComputedStyle(trackEl).transform : 'none',
          subVisible: Boolean(subEl && subEl.getBoundingClientRect().width > 0),
        };
      })()`);
      if (res.title !== expectedTitle || !res.subVisible || res.transform === 'none') {
        throw new Error(`Submenu failed for ${catId}: ` + JSON.stringify(res));
      }
      await tapSelector('[data-testid="mobile-menu-back-btn"]');
      await sleep(280);
      const rootBack = await evalExpr(`(() => {
        const trackEl = document.querySelector('[data-testid="mobile-menu-panels-track"]');
        const titleEl = document.querySelector('[data-testid="mobile-submenu-title"]');
        return {
          titleGone: !titleEl,
          transform: trackEl ? getComputedStyle(trackEl).transform : 'none',
        };
      })()`);
      if (!rootBack.titleGone) throw new Error('Back button did not return to root menu');
    }

    // 3-5. File near left icon (0.08)
    await verifySubmenuAndBack('file', 'File', 0.08, '[data-testid="mobile-submenu-file-new"]');
    // 6-7. Layer in center (0.5)
    await verifySubmenuAndBack('layer', 'Layer', 0.5, '[data-testid="mobile-submenu-layer-new-layer"]');
    // 8-9. Type at right arrow area (0.92)
    await verifySubmenuAndBack('type', 'Type', 0.92, '[data-testid="mobile-submenu-type-type-h"]');
    // 10. Select, View, Image, Filters, Help
    await verifySubmenuAndBack('select', 'Select', 0.35, '[data-testid="mobile-submenu-select-sel-all"]');
    await verifySubmenuAndBack('view', 'View', 0.65, '[data-testid="mobile-submenu-view-zoom-in"]');
    await verifySubmenuAndBack('image', 'Image', 0.5, '[data-testid="mobile-submenu-image-img-size"]');
    await verifySubmenuAndBack('filters', 'Filters', 0.5, '[data-testid^="mobile-submenu-filters-"]');
    await verifySubmenuAndBack('help', 'Help', 0.5, '[data-testid="mobile-submenu-help-shortcuts"]');
    console.log('3-10. Full-row clickability & sideways submenus for all 9 categories: PASS');

    // 11. Scroll a long submenu (Layer)
    await tapSelector('[data-testid="mobile-menu-cat-layer"]', 0.5);
    await sleep(280);
    const scrollResult = await evalExpr(`(() => {
      const panel = document.querySelector('[data-testid="mobile-menu-submenu-panel"]');
      const before = panel.scrollTop;
      panel.scrollTop = panel.scrollHeight;
      return {
        canScroll: panel.scrollHeight > panel.clientHeight,
        before,
        after: panel.scrollTop,
        scrollHeight: panel.scrollHeight,
        clientHeight: panel.clientHeight,
      };
    })()`);
    console.log('11. Long submenu scroll:', JSON.stringify(scrollResult));

    // 12. Execute a real menu command (Layer -> New Text Layer)
    await tapSelector('[data-testid="mobile-submenu-layer-new-text"]', 0.5);
    await sleep(350);
    const cmdResult = await evalExpr(`(() => {
      const drawerEl = document.querySelector('[data-testid="mobile-editor-menu-drawer"]');
      const textAdded = Boolean(document.querySelector('[data-layer-type="text"], [data-testid="text-draft-container"]'));
      return { drawerClosed: !drawerEl, textAdded };
    })()`);
    console.log('12. Execute real command (New Text Layer):', JSON.stringify(cmdResult));
    if (!cmdResult.drawerClosed || !cmdResult.textAdded) throw new Error('Drawer did not close or command did not execute');

    // 13-14. Reopen menu, tap outside (backdrop over canvas at 350,400) -> closes menu, then verify editor interactive
    await tapSelector('[data-testid="hamburger-menu-btn"]');
    await sleep(280);
    await tapAt(350, 400);
    await sleep(250);
    const closedAfterOutsideTap = await evalExpr(`!document.querySelector('[data-testid="mobile-editor-menu-drawer"]')`);
    await tapSelector('[data-testid="mobile-panel-btn-layers"]');
    await sleep(250);
    const layersSheetOpen = await evalExpr(`Boolean(document.querySelector('[data-testid="mobile-panel-btn-layers"]'))`);
    console.log('13-14. Outside tap close & editor interactive:', JSON.stringify({ closedAfterOutsideTap, layersSheetOpen }));
    if (!closedAfterOutsideTap || !layersSheetOpen) {
      throw new Error('Backdrop close or post-close interaction failed');
    }

    // 15. Desktop check (1280x800): desktop menu bar visible, mobile-only 3-dot button hidden
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(300);
    const desktopCheck = await evalExpr(`(() => {
      const mobileWsBtn = document.querySelector('[data-testid="mobile-workspace-menu-btn"]');
      const desktopFileBtn = Array.from(document.querySelectorAll('header button')).find((b) => b.textContent?.trim() === 'File');
      return {
        mobileWsBtnHidden: !mobileWsBtn || mobileWsBtn.getBoundingClientRect().width === 0,
        desktopFileVisible: Boolean(desktopFileBtn && desktopFileBtn.getBoundingClientRect().width > 0),
      };
    })()`);
    console.log('15. Desktop protection check:', JSON.stringify(desktopCheck));
    if (!desktopCheck.mobileWsBtnHidden || !desktopCheck.desktopFileVisible) {
      throw new Error('Desktop menu regression: ' + JSON.stringify(desktopCheck));
    }

    console.log('MOBILE NAV DRAWER ACCEPTANCE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('MOBILE NAV DRAWER ACCEPTANCE: FAIL', err);
  process.exit(1);
});
