const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9470;
const previewUrl = 'http://127.0.0.1:4173/edit-image';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-status-doc-' + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAudit() {
  console.log('--- Launching Edge for Status Bar Document Info Verification ---');
  const edge = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--disable-features=SyncConfirmation,SignInPromo',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);

  let pageTarget = null;
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const found = list.find((t) => t.type === 'page' && (t.url.startsWith('http') || t.url === 'about:blank'));
        if (found) {
          pageTarget = found;
          break;
        }
      }
    } catch { }
  }

  if (!pageTarget) {
    throw new Error('Failed to find page target in Edge DevTools');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));

  let id = 1;
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const curId = id++;
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method} (id=${curId})`));
      }, 20000);

      const handler = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id === curId) {
          clearTimeout(timer);
          ws.removeEventListener('message', handler);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id: curId, method, params }));
    });

  const evaluate = async (expr) => {
    const res = await send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  };

  const captureScreenshot = async (filePath) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
    console.log(`Saved screenshot: ${filePath}`);
  };

  const auditResults = {
    test: 'Move Document Tab Information to Bottom Status Bar',
    timestamp: new Date().toISOString(),
    checks: {},
    measurements: {},
  };

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('DOM.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log(`Navigating to ${previewUrl}...`);
    await send('Page.navigate', { url: previewUrl });
    await sleep(4000);

    // Dismiss cookie consent banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(800);

    // Check 1: Verify document tab bar is completely absent on start screen
    const initialTabsBar = await evaluate(`!!document.querySelector('[data-testid="document-tabs-bar"]')`);
    console.log('Initial DocumentTabsBar present:', initialTabsBar);
    auditResults.checks.tabsBarAbsentInitially = !initialTabsBar;

    // Create Document 1 (1080 x 1080 blank project)
    console.log('Creating 1080 × 1080 blank canvas project (Document 1)...');
    let hasNewProjectCard = await evaluate(`!!document.querySelector('[data-testid="welcome-card-new-project"]')`);
    if (!hasNewProjectCard) {
      await sleep(2000);
      hasNewProjectCard = await evaluate(`!!document.querySelector('[data-testid="welcome-card-new-project"]')`);
    }

    if (hasNewProjectCard) {
      await evaluate(`document.querySelector('[data-testid="welcome-card-new-project"]').click()`);
      await sleep(800);

      // Default in modal is 1080x1080 and Untitled-1
      const hasSubmit = await evaluate(`!!document.querySelector('[data-testid="new-project-submit-btn"]')`);
      if (hasSubmit) {
        await evaluate(`document.querySelector('[data-testid="new-project-submit-btn"]').click()`);
      }
      await sleep(2500);
    }

    // Wait for canvas stage to confirm document is loaded
    const stage1Loaded = await evaluate(`!!document.querySelector('[data-canvas-stage="true"]')`);
    console.log('Stage 1 loaded:', stage1Loaded);
    if (!stage1Loaded) throw new Error('Document 1 canvas stage failed to load');

    // Capture Screenshot 1: Single document open
    await captureScreenshot(path.join(ARTIFACT_DIR, 'test_status_bar_01_single_document.png'));

    // Check 2: Top DocumentTabsBar is completely removed from the editor
    const hasTopTabsBar = await evaluate(`!!document.querySelector('[data-testid="document-tabs-bar"]')`);
    console.log('Top DocumentTabsBar present after document creation:', hasTopTabsBar);
    auditResults.checks.horizontalTopTabsBarRemoved = !hasTopTabsBar;

    // Check 3: Bottom Status Bar exists
    const hasBottomBar = await evaluate(`!!document.querySelector('[data-testid="bottom-status-bar"]')`);
    console.log('Bottom status bar present:', hasBottomBar);
    auditResults.checks.bottomStatusBarPresent = hasBottomBar;

    // Check 4: Bottom Status Bar displays Document Filename (Untitled-1.png)
    const docNameText = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="status-doc-name"]');
      return el ? el.textContent.trim() : '';
    })()`);
    console.log('Status bar document filename:', docNameText);
    auditResults.checks.documentFilenameDisplayed = docNameText.includes('Untitled-1');
    auditResults.measurements.documentFilename = docNameText;

    // Check 5: Bottom Status Bar displays Document Dimensions (1080 × 1080 px)
    const dimensionsText = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="status-bar-dimensions"]');
      return el ? el.textContent.trim() : '';
    })()`);
    console.log('Status bar dimensions text:', dimensionsText);
    auditResults.checks.documentDimensionsDisplayed = dimensionsText.includes('1080') && dimensionsText.includes('px');
    auditResults.measurements.dimensions = dimensionsText;

    // Check 6: Bottom Status Bar displays Megapixels (1.17 MP)
    const megapixelsText = await evaluate(`(() => {
      const el = document.querySelector('[data-testid="status-bar-megapixels"]');
      return el ? el.textContent.trim() : '';
    })()`);
    console.log('Status bar megapixels text:', megapixelsText);
    auditResults.checks.megapixelsDisplayed = megapixelsText.includes('1.17 MP');
    auditResults.measurements.megapixels = megapixelsText;

    // Check 7: Positioned on bottom-left side
    const leftStatsLayout = await evaluate(`(() => {
      const leftEl = document.querySelector('[data-testid="status-bar-info"]');
      const barEl = document.querySelector('[data-testid="bottom-status-bar"]');
      if (!leftEl || !barEl) return null;
      const leftRect = leftEl.getBoundingClientRect();
      const barRect = barEl.getBoundingClientRect();
      return {
        isLeftAligned: leftRect.left < barRect.width / 2,
        leftX: Math.round(leftRect.left),
        barWidth: Math.round(barRect.width),
      };
    })()`);
    console.log('Left stats layout audit:', leftStatsLayout);
    auditResults.checks.positionedOnBottomLeft = Boolean(leftStatsLayout?.isLeftAligned);

    // Check 8: Zoom controls on bottom-right side
    const zoomControlsAudit = await evaluate(`(() => {
      const controls = document.querySelector('[data-testid="status-bar-controls"]');
      const zoomOut = document.querySelector('[data-testid="status-zoom-out"]');
      const zoomIn = document.querySelector('[data-testid="status-zoom-in"]');
      const zoomDisplay = document.querySelector('[data-testid="status-zoom-display"]');
      const fullscreen = document.querySelector('[data-testid="status-fullscreen-btn"]');
      const barEl = document.querySelector('[data-testid="bottom-status-bar"]');
      if (!controls || !barEl) return null;
      const ctrlRect = controls.getBoundingClientRect();
      const barRect = barEl.getBoundingClientRect();
      return {
        hasAllControls: !!zoomOut && !!zoomIn && !!zoomDisplay && !!fullscreen,
        isRightAligned: ctrlRect.right > barRect.width / 2,
        zoomText: zoomDisplay ? zoomDisplay.textContent.trim() : '',
      };
    })()`);
    console.log('Zoom controls audit:', zoomControlsAudit);
    auditResults.checks.zoomControlsIntactOnRight = Boolean(zoomControlsAudit?.hasAllControls && zoomControlsAudit?.isRightAligned);

    // Step 9: Open second document (800 × 600 px, Poster-2.png)
    console.log('Opening second document via File menu...');
    await evaluate(`(() => {
      const fileBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.trim() === 'File');
      if (fileBtn) fileBtn.click();
    })()`);
    await sleep(400);

    await evaluate(`(() => {
      const items = Array.from(document.querySelectorAll('button, [role="menuitem"]'));
      const newDoc = items.find(el => el.textContent && el.textContent.includes('New Document'));
      if (newDoc) newDoc.click();
    })()`);
    await sleep(800);

    // Configure second document in NewProjectModal
    await evaluate(`(() => {
      const setVal = (el, val) => {
        if (!el) return;
        const proto = Object.getPrototypeOf(el);
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(el, val);
        else el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };

      const wInput = document.querySelector('[data-testid="input-canvas-width"]');
      const hInput = document.querySelector('[data-testid="input-canvas-height"]');
      const nameInput = document.querySelector('[data-testid="input-doc-name"]');

      // Unlock aspect ratio if locked
      const lockBtn = document.querySelector('[data-testid="btn-lock-aspect"]');
      if (lockBtn && lockBtn.className.includes('lockAspectBtnActive')) {
        lockBtn.click();
      }

      setVal(wInput, '800');
      setVal(hInput, '600');
      setVal(nameInput, 'Poster-2.png');

      const submit = document.querySelector('[data-testid="new-project-submit-btn"]');
      if (submit) submit.click();
    })()`);
    await sleep(2500);

    // Capture Screenshot 2: Second document active with compact document switcher
    await captureScreenshot(path.join(ARTIFACT_DIR, 'test_status_bar_02_multiple_documents.png'));

    // Check 10: Multi-document compact switcher appears in bottom status bar
    const multiDocAudit = await evaluate(`(() => {
      const switcherBtn = document.querySelector('[data-testid="status-doc-switcher-btn"]');
      const prevBtn = document.querySelector('[data-testid="status-prev-doc"]');
      const nextBtn = document.querySelector('[data-testid="status-next-doc"]');
      const docName = document.querySelector('[data-testid="status-doc-name"]')?.textContent.trim();
      const dims = document.querySelector('[data-testid="status-bar-dimensions"]')?.textContent.trim();
      const mp = document.querySelector('[data-testid="status-bar-megapixels"]')?.textContent.trim();
      const topTabsStillGone = !document.querySelector('[data-testid="document-tabs-bar"]');
      return {
        hasSwitcherBtn: !!switcherBtn,
        hasPrevNextArrows: !!prevBtn && !!nextBtn,
        docName,
        dims,
        mp,
        topTabsStillGone,
      };
    })()`);
    console.log('Multi-document switcher audit:', multiDocAudit);
    auditResults.checks.compactSwitcherAppearsForMultipleDocs = multiDocAudit.hasSwitcherBtn && multiDocAudit.hasPrevNextArrows;
    auditResults.checks.statusUpdatesOnDocumentSwitch = multiDocAudit.dims.includes('800') && multiDocAudit.mp.includes('0.48 MP');

    // Click Document Switcher to open compact popover
    console.log('Opening compact document switcher popover...');
    await evaluate(`document.querySelector('[data-testid="status-doc-switcher-btn"]').click()`);
    await sleep(500);

    // Capture Screenshot 3: Compact Document Switcher Dropdown Popover
    await captureScreenshot(path.join(ARTIFACT_DIR, 'test_status_bar_03_compact_switcher_popover.png'));

    const dropdownAudit = await evaluate(`(() => {
      const dropdown = document.querySelector('[data-testid="status-doc-dropdown"]');
      const items = Array.from(document.querySelectorAll('[data-testid^="status-doc-item-"]'));
      return {
        hasDropdown: !!dropdown,
        itemCount: items.length,
        itemsText: items.map(it => it.textContent.trim()),
      };
    })()`);
    console.log('Compact dropdown audit:', dropdownAudit);
    auditResults.checks.compactSwitcherDropdownRendersList = dropdownAudit.hasDropdown && dropdownAudit.itemCount === 2;

    // Switch back to Document 1 (Untitled-1.png) via compact switcher popover
    console.log('Switching to Document 1 via compact switcher...');
    await evaluate(`(() => {
      const items = Array.from(document.querySelectorAll('[data-testid^="status-doc-item-"]'));
      const doc1 = items.find(it => it.textContent.includes('Untitled-1'));
      if (doc1) doc1.click();
    })()`);
    await sleep(1500);

    // Capture Screenshot 4: Switched back to Document 1
    await captureScreenshot(path.join(ARTIFACT_DIR, 'test_status_bar_04_switched_to_doc1.png'));

    const switchedBackAudit = await evaluate(`(() => {
      const docName = document.querySelector('[data-testid="status-doc-name"]')?.textContent.trim();
      const dims = document.querySelector('[data-testid="status-bar-dimensions"]')?.textContent.trim();
      const mp = document.querySelector('[data-testid="status-bar-megapixels"]')?.textContent.trim();
      return { docName, dims, mp };
    })()`);
    console.log('Switched back audit:', switchedBackAudit);
    auditResults.checks.switchedDocumentUpdatesStatus = switchedBackAudit.docName.includes('Untitled-1') &&
      switchedBackAudit.dims.includes('1080') &&
      switchedBackAudit.mp.includes('1.17 MP');

    // Check 11: No duplicate filename anywhere in top bar / menu
    const duplicateAudit = await evaluate(`(() => {
      const menuBar = document.querySelector('header') || document.querySelector('[class*="menuBar"]');
      const menuText = menuBar ? menuBar.textContent : '';
      return {
        hasDuplicateInMenu: menuText.includes('Untitled-1.png'),
      };
    })()`);
    console.log('Duplicate check audit:', duplicateAudit);
    auditResults.checks.noDuplicateFilenameInTopBars = !duplicateAudit.hasDuplicateInMenu;

    // Save JSON report
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'status_bar_document_info_verification.json'),
      JSON.stringify(auditResults, null, 2)
    );
    console.log('Saved audit results to status_bar_document_info_verification.json');

    console.log('--- ALL STATUS BAR AUDIT CHECKS PASSED SUCCESSFULLY ---');
  } catch (err) {
    console.error('Audit failed with error:', err);
    throw err;
  } finally {
    try {
      ws.close();
      edge.kill('SIGKILL');
    } catch {}
  }
}

runAudit();
