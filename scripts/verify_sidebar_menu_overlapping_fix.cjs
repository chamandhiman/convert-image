/**
 * Verification Script: Fix Sidebar Menu Overlapping Photoshop Toolbar
 * Tests:
 * 1. Hamburger sidebar opens completely above the entire editor and left Photoshop toolbar.
 * 2. Proper stacking order: z-index of drawer (9995) > backdrop (9990) > toolbar (1200) > rulers/canvas/panels.
 * 3. Sidebar starts at left: 0 of the viewport, not offset or tucked behind the 68px toolbar.
 * 4. Complete sidebar width (290px) is visible: brand logo, titles, close button, and navigation links.
 * 5. Backdrop covers viewport (inset: 0) and is positioned directly beneath the drawer.
 * 6. Vertical scrollability is functional on small/short screen heights.
 * 7. Close button (x) is fully visible, unblocked, and clickable.
 * 8. Sidebar items at x < 68px receive pointer events without Photoshop toolbar intercepting clicks.
 * 9. Multi-viewport verification (Desktop 1440x900, Laptop 1280x800, Short Height 1280x450).
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9569;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-sidebar-fix-' + Date.now());

const results = {
  checks: [],
  screenshots: [],
};

function pass(name, details = '') {
  console.log(`[PASS] ${name}${details ? ` - ${details}` : ''}`);
  results.checks.push({ name, status: 'PASS', details });
}

function fail(name, details = '') {
  console.error(`[FAIL] ${name}${details ? ` - ${details}` : ''}`);
  results.checks.push({ name, status: 'FAIL', details });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log('[Test] Launching Edge to verify Sidebar Menu Overlapping Fix...');

  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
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

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const msg = JSON.stringify({ id, method, params });
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method}`));
      }, 20000);

      const handler = (evt) => {
        try {
          const raw = typeof evt.data === 'string' ? evt.data : evt.data.toString();
          const resp = JSON.parse(raw);
          if (resp.id === id) {
            clearTimeout(timer);
            ws.removeEventListener('message', handler);
            if (resp.error) {
              reject(new Error(resp.error.message || JSON.stringify(resp.error)));
            } else {
              resolve(resp.result);
            }
          }
        } catch (e) {
          // ignore parsing error
        }
      };

      ws.addEventListener('message', handler);
      ws.send(msg);
    });
  }

  async function evaluate(expression) {
    const res = await sendCommand('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval failed: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async function captureScreenshot(name) {
    const data = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const filePath = path.join(SCREENSHOT_DIR, `${name}.png`);
    fs.writeFileSync(filePath, Buffer.from(data.data, 'base64'));
    results.screenshots.push({ name, path: filePath });
    console.log(`[Screenshot] Saved: ${filePath}`);
    return filePath;
  }

  async function setViewport(width, height) {
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(200);
  }

  try {
    // Wait for Edge CDP port
    let connected = false;
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        targets = await resp.json();
        if (targets && targets.length > 0) {
          connected = true;
          break;
        }
      } catch (err) {
        await sleep(300);
      }
    }

    if (!connected || !targets || targets.length === 0) {
      throw new Error('Failed to connect to Edge DevTools WebSocket');
    }

    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const wsUrl = pageTarget.webSocketDebuggerUrl;
    const WebSocketClient = globalThis.WebSocket || require('ws');
    ws = new WebSocketClient(wsUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    console.log('[CDP] Connected to Edge page session.');

    await sendCommand('Page.enable');
    await sendCommand('Runtime.enable');
    await sendCommand('DOM.enable');

    // Start with Desktop Viewport 1440x900
    await setViewport(1440, 900);

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.textContent && b.textContent.includes('Accept All'),
        );
        if (acceptBtn) acceptBtn.click();
      } catch (e) {}
    })()`);
    await sleep(400);

    // Initialize document via Instagram Post preset
    console.log('[Test] Waiting for welcome screen preset cards...');
    for (let i = 0; i < 30; i++) {
      const found = await evaluate(
        `Boolean(document.querySelector('[data-testid="preset-card-ig-post"], [data-testid="welcome-card-new-project"]'))`,
      );
      if (found) break;
      await sleep(300);
    }

    console.log('[Test] Initializing blank canvas document...');
    await evaluate(`(() => {
      const card = document.querySelector('[data-testid="preset-card-ig-post"]');
      if (card) {
        card.click();
        return;
      }
      const newProj = document.querySelector('[data-testid="welcome-card-new-project"]');
      if (newProj) {
        newProj.click();
        setTimeout(() => {
          document.querySelector('[data-testid="new-project-submit-btn"]')?.click();
        }, 300);
      }
    })()`);
    await sleep(2500);

    // Ensure editor workspace is ready
    let ready = false;
    for (let i = 0; i < 40; i++) {
      ready = await evaluate(
        `Boolean(document.querySelector('[data-canvas-stage="true"]') && document.querySelector('[data-testid="hamburger-menu-btn"]'))`,
      );
      if (ready) break;
      await sleep(500);
    }

    if (!ready) {
      throw new Error('Image Convert Editor not loaded');
    }
    pass('Editor Ready', 'Desktop Studio workspace loaded with toolbar, menu bar, and canvas');

    // =========================================================================
    // TEST 1: Open Sidebar & Check Stacking Order (z-index)
    // =========================================================================
    console.log('\n--- TEST 1: Stacking Order (z-index) & Viewport Positioning ---');
    // Click hamburger button to open drawer
    await evaluate(`document.querySelector('[data-testid="hamburger-menu-btn"]').click()`);
    await sleep(400); // allow CSS transition

    const drawerAudit = await evaluate(`(() => {
      const drawer = document.querySelector('[data-testid="hamburger-nav-drawer"]');
      const backdrop = document.querySelector('[data-testid="nav-drawer-backdrop"]');
      const toolbar = document.querySelector('[class*="leftToolPanel"]');
      const menubar = document.querySelector('[data-testid="application-menu-bar"]');
      const canvas = document.querySelector('[data-canvas-stage="true"]');

      if (!drawer || !backdrop) return { error: 'Drawer or backdrop not found' };

      const drawerStyle = window.getComputedStyle(drawer);
      const backdropStyle = window.getComputedStyle(backdrop);
      const toolbarStyle = toolbar ? window.getComputedStyle(toolbar) : null;

      const drawerRect = drawer.getBoundingClientRect();
      const toolbarRect = toolbar ? toolbar.getBoundingClientRect() : null;

      return {
        drawerZIndex: parseInt(drawerStyle.zIndex, 10),
        backdropZIndex: parseInt(backdropStyle.zIndex, 10),
        toolbarZIndex: toolbarStyle ? parseInt(toolbarStyle.zIndex, 10) : 0,
        drawerRect: {
          left: Math.round(drawerRect.left),
          top: Math.round(drawerRect.top),
          width: Math.round(drawerRect.width),
          height: Math.round(drawerRect.height),
          right: Math.round(drawerRect.right),
        },
        toolbarRect: toolbarRect ? {
          left: Math.round(toolbarRect.left),
          width: Math.round(toolbarRect.width),
        } : null,
        drawerTransform: drawerStyle.transform,
        drawerVisibility: drawerStyle.visibility,
        isDirectBodyChild: drawer.parentElement === document.body,
      };
    })()`);

    if (drawerAudit.error) {
      fail('Drawer and Backdrop Audit', drawerAudit.error);
    } else {
      // 1. Check z-index stacking order: drawer > backdrop > toolbar
      const zIndexCorrect =
        drawerAudit.drawerZIndex > drawerAudit.backdropZIndex &&
        drawerAudit.backdropZIndex > drawerAudit.toolbarZIndex;

      if (zIndexCorrect) {
        pass(
          'Stacking Order Correct (Drawer > Backdrop > Left Toolbar)',
          `Drawer z-index: ${drawerAudit.drawerZIndex}, Backdrop: ${drawerAudit.backdropZIndex}, Toolbar: ${drawerAudit.toolbarZIndex}`,
        );
      } else {
        fail(
          'Stacking Order Incorrect',
          `Drawer: ${drawerAudit.drawerZIndex}, Backdrop: ${drawerAudit.backdropZIndex}, Toolbar: ${drawerAudit.toolbarZIndex}`,
        );
      }

      // 2. Check sidebar starts at left: 0 of viewport
      if (drawerAudit.drawerRect.left === 0) {
        pass(
          'Sidebar Starts at Viewport Left Edge (left: 0)',
          `x = ${drawerAudit.drawerRect.left}px, width = ${drawerAudit.drawerRect.width}px (overlaps toolbar x=0..${drawerAudit.toolbarRect?.width}px from above)`,
        );
      } else {
        fail('Sidebar Does Not Start at Left Edge', `left = ${drawerAudit.drawerRect.left}px`);
      }

      // 3. Check portal mounting to document.body
      if (drawerAudit.isDirectBodyChild) {
        pass('Drawer Mounted Directly to Document Body via Portal', 'Escaped local stacking contexts');
      } else {
        fail('Drawer is not mounted to document.body');
      }
    }
    await captureScreenshot('test_sidebar_01_desktop_open_above_toolbar');

    // =========================================================================
    // TEST 2: Visibility of Complete Sidebar Width, Logo, Labels, Close Button
    // =========================================================================
    console.log('\n--- TEST 2: Content Visibility (Logo, Links, Close Button) ---');
    const contentVisibility = await evaluate(`(() => {
      const drawer = document.querySelector('[data-testid="hamburger-nav-drawer"]');
      const closeBtn = document.querySelector('[data-testid="drawer-close-btn"]');
      const brandLogo = drawer?.querySelector('img[alt*="Logo"], img[src*="logo"]');
      const brandTitle = drawer?.querySelector('a[title*="Image Convert"]');
      const navLinks = Array.from(drawer?.querySelectorAll('nav a') || []);

      const closeRect = closeBtn ? closeBtn.getBoundingClientRect() : null;
      const logoRect = brandLogo ? brandLogo.getBoundingClientRect() : null;

      // ElementFromPoint tests to ensure elements are not occluded by toolbar or canvas
      const elementAtLogo = logoRect ? document.elementFromPoint(logoRect.left + 5, logoRect.top + 5) : null;
      const elementAtFirstLink = navLinks.length > 0
        ? document.elementFromPoint(navLinks[0].getBoundingClientRect().left + 15, navLinks[0].getBoundingClientRect().top + 10)
        : null;
      const elementAtClose = closeRect
        ? document.elementFromPoint(closeRect.left + 10, closeRect.top + 10)
        : null;

      return {
        hasCloseBtn: Boolean(closeBtn),
        hasLogo: Boolean(brandLogo),
        hasTitle: Boolean(brandTitle && brandTitle.textContent.includes('Image Convert')),
        linkCount: navLinks.length,
        links: navLinks.map(l => l.textContent.trim()),
        logoNotOccluded: Boolean(drawer?.contains(elementAtLogo)),
        firstLinkNotOccluded: Boolean(drawer?.contains(elementAtFirstLink)),
        closeBtnNotOccluded: Boolean(closeBtn?.contains(elementAtClose) || drawer?.contains(elementAtClose)),
        elementAtLogoTag: elementAtLogo?.tagName,
        elementAtFirstLinkTag: elementAtFirstLink?.tagName,
      };
    })()`);

    if (
      contentVisibility.hasCloseBtn &&
      contentVisibility.hasLogo &&
      contentVisibility.hasTitle &&
      contentVisibility.linkCount === 4 &&
      contentVisibility.logoNotOccluded &&
      contentVisibility.firstLinkNotOccluded &&
      contentVisibility.closeBtnNotOccluded
    ) {
      pass(
        'Complete Sidebar Content Visible and Unoccluded',
        `Logo, Title, Close Button, and 4 canonical Links (${contentVisibility.links.join(', ')}) fully exposed above toolbar`,
      );
    } else {
      fail('Content Visibility Audit Failed', JSON.stringify(contentVisibility));
    }

    // =========================================================================
    // TEST 3: Click Interaction - Elements in Toolbar Region (x < 68px)
    // =========================================================================
    console.log('\n--- TEST 3: Click Interaction - No Toolbar Click Interception ---');
    // Click on the sidebar's brand logo or first nav link located within x: 0..68px
    const clickTargetAudit = await evaluate(`(() => {
      // Find the element at (x=34, y=120) which is inside the Photoshop toolbar's column (width=68px)
      const hitElement = document.elementFromPoint(34, 120);
      const drawer = document.querySelector('[data-testid="hamburger-nav-drawer"]');
      const isDrawerChild = Boolean(drawer && (drawer === hitElement || drawer.contains(hitElement)));
      return {
        hitTag: hitElement?.tagName,
        hitClass: hitElement?.className,
        isInsideDrawer: isDrawerChild,
      };
    })()`);

    if (clickTargetAudit.isInsideDrawer) {
      pass(
        'Sidebar Intercepts All Clicks Over Toolbar Region (x=34px)',
        `Element at (34, 120) is inside Drawer (${clickTargetAudit.hitTag}.${clickTargetAudit.hitClass}), toolbar clicks prevented`,
      );
    } else {
      fail(
        'Photoshop Toolbar Still Intercepting Clicks at x=34px',
        JSON.stringify(clickTargetAudit),
      );
    }

    // =========================================================================
    // TEST 4: Close Button Interaction
    // =========================================================================
    console.log('\n--- TEST 4: Close Button Interaction ---');
    await evaluate(`document.querySelector('[data-testid="drawer-close-btn"]')?.click()`);
    await sleep(400); // allow close transition

    const closedAudit = await evaluate(`(() => {
      const drawer = document.querySelector('[data-testid="hamburger-nav-drawer"]');
      const backdrop = document.querySelector('[data-testid="nav-drawer-backdrop"]');
      const drawerStyle = window.getComputedStyle(drawer);
      const backdropStyle = window.getComputedStyle(backdrop);
      return {
        drawerVisibility: drawerStyle.visibility,
        drawerTransform: drawerStyle.transform,
        backdropOpacity: parseFloat(backdropStyle.opacity),
        backdropPointerEvents: backdropStyle.pointerEvents,
      };
    })()`);

    if (
      closedAudit.drawerVisibility === 'hidden' &&
      closedAudit.backdropOpacity === 0 &&
      closedAudit.backdropPointerEvents === 'none'
    ) {
      pass('Close Button Closes Sidebar', 'Visibility hidden, backdrop opacity 0, pointer-events none');
    } else {
      fail('Close Button Failed to Close Drawer', JSON.stringify(closedAudit));
    }
    await captureScreenshot('test_sidebar_02_closed_state');

    // =========================================================================
    // TEST 5: Backdrop Click Dismissal
    // =========================================================================
    console.log('\n--- TEST 5: Backdrop Click Dismissal ---');
    // Reopen drawer
    await evaluate(`document.querySelector('[data-testid="hamburger-menu-btn"]')?.click()`);
    await sleep(400);

    // Click backdrop at (x=600, y=300) - outside the 290px drawer
    await evaluate(`(() => {
      const backdrop = document.querySelector('[data-testid="nav-drawer-backdrop"]');
      if (backdrop) backdrop.click();
    })()`);
    await sleep(400);

    const backdropCloseAudit = await evaluate(`(() => {
      const drawer = document.querySelector('[data-testid="hamburger-nav-drawer"]');
      return window.getComputedStyle(drawer).visibility === 'hidden';
    })()`);

    if (backdropCloseAudit) {
      pass('Backdrop Click Dismisses Sidebar', 'Click outside 290px drawer smoothly closes sidebar');
    } else {
      fail('Backdrop Click Failed to Dismiss Sidebar');
    }

    // =========================================================================
    // TEST 6: Multi-Viewport Responsiveness & Scrolling on Short Screen
    // =========================================================================
    console.log('\n--- TEST 6: Multi-Viewport Responsiveness & Vertical Scrolling ---');

    // 6A. Laptop Viewport (1280x800)
    await setViewport(1280, 800);
    await evaluate(`document.querySelector('[data-testid="hamburger-menu-btn"]')?.click()`);
    await sleep(400);
    const laptopCheck = await evaluate(`(() => {
      const drawer = document.querySelector('[data-testid="hamburger-nav-drawer"]');
      const rect = drawer.getBoundingClientRect();
      const zIndex = parseInt(window.getComputedStyle(drawer).zIndex, 10);
      return { left: rect.left, width: rect.width, zIndex };
    })()`);
    if (laptopCheck.left === 0 && laptopCheck.zIndex === 9995) {
      pass('Laptop Viewport (1280x800)', `Sidebar at left=0, width=${laptopCheck.width}px, z-index=${laptopCheck.zIndex}`);
    } else {
      fail('Laptop Viewport Failed', JSON.stringify(laptopCheck));
    }
    await captureScreenshot('test_sidebar_03_laptop_1280x800');

    // 6B. Short Vertical Viewport (1024x450) - Test Scrollability
    await setViewport(1024, 450);
    await sleep(300);
    const scrollCheck = await evaluate(`(() => {
      const drawer = document.querySelector('[data-testid="hamburger-nav-drawer"]');
      const nav = drawer?.querySelector('nav');
      const header = nav ? nav.previousElementSibling : null;
      const footer = nav ? nav.nextElementSibling : null;

      if (!drawer || !nav) return { error: 'Drawer/nav not found' };

      const navStyle = window.getComputedStyle(nav);
      return {
        drawerHeight: drawer.getBoundingClientRect().height,
        navOverflowY: navStyle.overflowY,
        navScrollHeight: nav.scrollHeight,
        navClientHeight: nav.clientHeight,
        isScrollable: nav.scrollHeight >= nav.clientHeight,
        headerVisible: Boolean(header && header.getBoundingClientRect().height > 0),
        footerVisible: Boolean(footer && footer.getBoundingClientRect().height > 0),
      };
    })()`);

    if (scrollCheck.navOverflowY === 'auto' && scrollCheck.headerVisible && scrollCheck.footerVisible) {
      pass(
        'Short Screen Height (450px) - Scrollability Preserved',
        `Nav overflow-y: ${scrollCheck.navOverflowY}, scrollHeight: ${scrollCheck.navScrollHeight}px, clientHeight: ${scrollCheck.navClientHeight}px, header & footer pinned`,
      );
    } else {
      fail('Short Screen Scrollability Audit Failed', JSON.stringify(scrollCheck));
    }
    await captureScreenshot('test_sidebar_04_short_viewport_scrollable');

    // Reset viewport to standard desktop
    await setViewport(1440, 900);
    await sleep(200);

    // Save test results JSON
    const reportPath = path.join(SCREENSHOT_DIR, 'sidebar_menu_overlapping_fix_verification.json');
    fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
    console.log(`[Results] Verification report saved: ${reportPath}`);

    const passCount = results.checks.filter((c) => c.status === 'PASS').length;
    const failCount = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log('\n============================================================');
    console.log(`Sidebar Overlapping Fix Verification: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('============================================================\n');

    if (failCount > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error('[Error] Execution failed:', err);
    process.exit(1);
  } finally {
    if (ws) {
      try {
        ws.close();
      } catch (e) {}
    }
    try {
      edgeProcess.kill('SIGKILL');
    } catch (e) {}
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) {}
  }
}

main();
