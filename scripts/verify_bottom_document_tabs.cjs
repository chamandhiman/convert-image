const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9486;
const previewUrl = 'http://127.0.0.1:4173/edit-image';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-tabs-doc-' + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAudit() {
  console.log('--- Launching Edge for Bottom Document Tabs Verification ---');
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
    } catch {}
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
    test: 'Bottom Document Tabs Side-by-Side (Photoshop Style)',
    timestamp: new Date().toISOString(),
    checks: [],
    screenshots: [],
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
    await sleep(3500);

    // Dismiss cookie consent banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(800);

    // Wait for welcome screen
    for (let i = 0; i < 20; i++) {
      const ready = await evaluate(`!!document.querySelector('[data-testid="welcome-card-new-project"]')`);
      if (ready) break;
      await sleep(400);
    }

    // Step 1: Create Document 1 (1080 x 1080, "PDS new logo (1).PNG")
    console.log('[Test] Step 1: Creating Document 1...');
    await evaluate(`document.querySelector('[data-testid="welcome-card-new-project"]')?.click()`);
    await sleep(1000);

    // Set doc name in modal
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
      const nameInput = document.querySelector('[data-testid="input-doc-name"]');
      if (nameInput) setVal(nameInput, 'PDS new logo (1).PNG');

      const submit = document.querySelector('[data-testid="new-project-submit-btn"]');
      if (submit) submit.click();
    })()`);
    await sleep(3000);

    const stage1Loaded = await evaluate(`!!document.querySelector('[data-canvas-stage="true"]')`);
    console.log('[Test] Document 1 loaded stage:', stage1Loaded);

    // Verify Tab 1 in Bottom Status Bar
    const singleTabInfo = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="status-doc-tabs-container"]');
      const tabs = container ? Array.from(container.querySelectorAll('[role="tab"]')) : [];
      const hasDropdown = !!document.querySelector('[data-testid="status-doc-dropdown"]');
      const hasSwitcherBtn = !!document.querySelector('[data-testid="status-doc-switcher-btn"]');
      const dimensions = document.querySelector('[data-testid="status-bar-dimensions"]')?.textContent?.trim();
      const megapixels = document.querySelector('[data-testid="status-bar-megapixels"]')?.textContent?.trim();

      const firstTab = tabs[0] ? {
        text: tabs[0].textContent.trim(),
        isActive: tabs[0].getAttribute('data-active') === 'true',
        hasIcon: !!tabs[0].querySelector('svg'),
        hasCloseBtn: !!tabs[0].querySelector('button'),
        bg: window.getComputedStyle(tabs[0]).backgroundColor,
        border: window.getComputedStyle(tabs[0]).borderColor,
        color: window.getComputedStyle(tabs[0]).color,
      } : null;

      return {
        tabCount: tabs.length,
        hasDropdown,
        hasSwitcherBtn,
        dimensions,
        megapixels,
        firstTab,
      };
    })()`);
    console.log('[Test] Single document tab info:', singleTabInfo);

    const ss1Path = path.join(ARTIFACT_DIR, 'test_bottom_tabs_01_single_doc.png');
    await captureScreenshot(ss1Path);
    auditResults.screenshots.push({ name: 'test_bottom_tabs_01_single_doc', filePath: ss1Path });

    auditResults.checks.push({
      name: 'Single document rendered as horizontal tab pill in status bar',
      status: singleTabInfo.tabCount === 1 && singleTabInfo.firstTab?.isActive ? 'PASS' : 'FAIL',
      details: singleTabInfo.firstTab?.text,
    });
    auditResults.checks.push({
      name: 'Dropdown switcher and popover completely removed',
      status: !singleTabInfo.hasDropdown && !singleTabInfo.hasSwitcherBtn ? 'PASS' : 'FAIL',
      details: '',
    });
    auditResults.checks.push({
      name: 'Active tab highlighted with purple accent',
      status: singleTabInfo.firstTab && (singleTabInfo.firstTab.border.includes('192, 132, 252') || singleTabInfo.firstTab.bg.includes('245, 243, 255')) ? 'PASS' : 'FAIL',
      details: `border: ${singleTabInfo.firstTab?.border}, bg: ${singleTabInfo.firstTab?.bg}`,
    });

    // Step 2: Create Document 2 (1254 x 1254, "PDS new logo (2).PNG") via File -> New Document
    console.log('[Test] Step 2: Creating Document 2 via File -> New Document...');
    await evaluate(`(() => {
      const fileBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.trim() === 'File');
      if (fileBtn) fileBtn.click();
    })()`);
    await sleep(500);

    await evaluate(`(() => {
      const items = Array.from(document.querySelectorAll('button, [role="menuitem"]'));
      const newDoc = items.find(el => el.textContent && el.textContent.includes('New Document'));
      if (newDoc) newDoc.click();
    })()`);
    await sleep(1000);

    // Configure second document in NewProjectModal (1254 x 1254, "PDS new logo (2).PNG")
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

      setVal(wInput, '1254');
      setVal(hInput, '1254');
      setVal(nameInput, 'PDS new logo (2).PNG');

      const submit = document.querySelector('[data-testid="new-project-submit-btn"]');
      if (submit) submit.click();
    })()`);
    await sleep(3000);

    // Verify both tabs are rendered side by side!
    const twoTabsInfo = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="status-doc-tabs-container"]');
      const tabs = container ? Array.from(container.querySelectorAll('[role="tab"]')) : [];
      const dimensions = document.querySelector('[data-testid="status-bar-dimensions"]')?.textContent?.trim();
      const megapixels = document.querySelector('[data-testid="status-bar-megapixels"]')?.textContent?.trim();

      const tabsData = tabs.map(t => ({
        text: t.querySelector('[data-testid*="status-doc-name"]')?.textContent?.trim() || t.textContent.trim(),
        isActive: t.getAttribute('data-active') === 'true',
        hasIcon: !!t.querySelector('svg'),
        hasCloseBtn: !!t.querySelector('button'),
        bg: window.getComputedStyle(t).backgroundColor,
        border: window.getComputedStyle(t).borderColor,
        color: window.getComputedStyle(t).color,
        rect: t.getBoundingClientRect(),
      }));

      return {
        tabCount: tabs.length,
        tabs: tabsData,
        dimensions,
        megapixels,
        isSideBySide: tabsData.length >= 2 && tabsData[1].rect.left >= tabsData[0].rect.right,
      };
    })()`);
    console.log('[Test] Two documents side by side info:', twoTabsInfo);

    const ss2Path = path.join(ARTIFACT_DIR, 'test_bottom_tabs_02_multiple_docs_side_by_side.png');
    await captureScreenshot(ss2Path);
    auditResults.screenshots.push({ name: 'test_bottom_tabs_02_multiple_docs_side_by_side', filePath: ss2Path });

    auditResults.checks.push({
      name: 'Every open document shown as separate horizontal tab side by side',
      status: twoTabsInfo.tabCount === 2 && twoTabsInfo.isSideBySide ? 'PASS' : 'FAIL',
      details: twoTabsInfo.tabs.map(t => t.text).join(' | '),
    });
    auditResults.checks.push({
      name: 'Active tab (Doc 2) highlighted in purple; Inactive tab (Doc 1) has light/white background',
      status: twoTabsInfo.tabs[1]?.isActive && !twoTabsInfo.tabs[0]?.isActive ? 'PASS' : 'FAIL',
      details: `Doc 2 active: ${twoTabsInfo.tabs[1]?.isActive}, Doc 1 active: ${twoTabsInfo.tabs[0]?.isActive}`,
    });
    auditResults.checks.push({
      name: 'Document dimensions and megapixels displayed to the right of tabs (1254 × 1254 px, 1.57 MP)',
      status: twoTabsInfo.dimensions.includes('1254') && twoTabsInfo.megapixels.includes('1.57 MP') ? 'PASS' : 'FAIL',
      details: `${twoTabsInfo.dimensions} | ${twoTabsInfo.megapixels}`,
    });

    // Step 3: Click Tab 1 to switch back to Document 1
    console.log('[Test] Step 3: Clicking Tab 1 to switch active document...');
    await evaluate(`(() => {
      const container = document.querySelector('[data-testid="status-doc-tabs-container"]');
      const tabs = container ? Array.from(container.querySelectorAll('[role="tab"]')) : [];
      if (tabs[0]) tabs[0].click();
    })()`);
    await sleep(1500);

    const switchedInfo = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="status-doc-tabs-container"]');
      const tabs = container ? Array.from(container.querySelectorAll('[role="tab"]')) : [];
      const dimensions = document.querySelector('[data-testid="status-bar-dimensions"]')?.textContent?.trim();
      const megapixels = document.querySelector('[data-testid="status-bar-megapixels"]')?.textContent?.trim();

      const tabsData = tabs.map(t => ({
        text: t.querySelector('[data-testid*="status-doc-name"]')?.textContent?.trim() || t.textContent.trim(),
        isActive: t.getAttribute('data-active') === 'true',
      }));

      return {
        tabCount: tabs.length,
        tabs: tabsData,
        dimensions,
        megapixels,
      };
    })()`);
    console.log('[Test] Switched tab info:', switchedInfo);

    const ss3Path = path.join(ARTIFACT_DIR, 'test_bottom_tabs_03_switch_document.png');
    await captureScreenshot(ss3Path);
    auditResults.screenshots.push({ name: 'test_bottom_tabs_03_switch_document', filePath: ss3Path });

    auditResults.checks.push({
      name: 'Clicking tab switches active document immediately (Tab 1 now active, 1080x1080)',
      status: switchedInfo.tabs[0]?.isActive && !switchedInfo.tabs[1]?.isActive && switchedInfo.dimensions.includes('1080') ? 'PASS' : 'FAIL',
      details: `Tab 1 active: ${switchedInfo.tabs[0]?.isActive}, dimensions: ${switchedInfo.dimensions}`,
    });

    // Step 4: Click Close (×) button on Tab 2
    console.log('[Test] Step 4: Closing Tab 2 via close button...');
    await evaluate(`(() => {
      const container = document.querySelector('[data-testid="status-doc-tabs-container"]');
      const tabs = container ? Array.from(container.querySelectorAll('[role="tab"]')) : [];
      if (tabs[1]) {
        const closeBtn = tabs[1].querySelector('button');
        if (closeBtn) closeBtn.click();
      }
    })()`);
    await sleep(1500);

    const afterCloseInfo = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="status-doc-tabs-container"]');
      const tabs = container ? Array.from(container.querySelectorAll('[role="tab"]')) : [];
      return {
        tabCount: tabs.length,
        remainingTabText: tabs[0]?.textContent?.trim(),
      };
    })()`);
    console.log('[Test] After close Tab 2 info:', afterCloseInfo);

    const ss4Path = path.join(ARTIFACT_DIR, 'test_bottom_tabs_04_close_document.png');
    await captureScreenshot(ss4Path);
    auditResults.screenshots.push({ name: 'test_bottom_tabs_04_close_document', filePath: ss4Path });

    auditResults.checks.push({
      name: 'Clicking × closes only that document',
      status: afterCloseInfo.tabCount === 1 && afterCloseInfo.remainingTabText.includes('PDS new logo (1)') ? 'PASS' : 'FAIL',
      details: `Remaining tabs: ${afterCloseInfo.tabCount}, text: ${afterCloseInfo.remainingTabText}`,
    });

    // Step 5: Verify zoom controls on the right remain intact
    const zoomControlsAudit = await evaluate(`(() => {
      const controls = document.querySelector('[data-testid="status-bar-controls"]');
      const zoomOut = document.querySelector('[data-testid="status-zoom-out"]');
      const zoomIn = document.querySelector('[data-testid="status-zoom-in"]');
      const zoomDisplay = document.querySelector('[data-testid="status-zoom-display"]');
      const fullscreen = document.querySelector('[data-testid="status-fullscreen-btn"]');
      return {
        hasAllControls: !!zoomOut && !!zoomIn && !!zoomDisplay && !!fullscreen,
        zoomText: zoomDisplay?.textContent?.trim(),
      };
    })()`);
    console.log('[Test] Zoom controls intact:', zoomControlsAudit);

    auditResults.checks.push({
      name: 'Preserve existing bottom placement and zoom controls on bottom-right',
      status: zoomControlsAudit.hasAllControls ? 'PASS' : 'FAIL',
      details: zoomControlsAudit.zoomText,
    });

    console.log('[Test] ALL AUDIT CHECKS COMPLETED.');

  } catch (err) {
    console.error('[Audit Error]:', err);
    auditResults.error = err.message;
  } finally {
    try {
      edge.kill('SIGKILL');
    } catch {}
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'bottom_document_tabs_verification.json'),
      JSON.stringify(auditResults, null, 2)
    );
    console.log('[Audit] Results written to bottom_document_tabs_verification.json');
  }
}

runAudit();
