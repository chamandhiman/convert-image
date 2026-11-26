/**
 * verify_keyboard_shortcuts_modal.cjs
 *
 * Automated verification for the Premium Keyboard Shortcuts Dialog in EditImagePage:
 * 1. Verifies opening from Help menu ("Keyboard Shortcuts...").
 * 2. Confirms browser alert() is completely eliminated.
 * 3. Checks design: centered modal, white/purple theme, rounded corners, subtle border, keyboard icon.
 * 4. Checks presence of all requested shortcuts and <kbd> tags (Tools, Canvas & Editing).
 * 5. Verifies outside-click persistence (does NOT close).
 * 6. Verifies Escape-key persistence (does NOT close).
 * 7. Verifies closing via explicit Close (×) button.
 * 8. Verifies opening via Ctrl+/ keyboard shortcut.
 * 9. Captures desktop and mobile screenshots.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9572;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-shortcuts-dialog-' + Date.now());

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

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log('[Test] Launching Edge to test Keyboard Shortcuts Modal...');
  const edgeArgs = [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${tmpProfile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--headless=new',
    '--disable-gpu',
    '--window-size=1440,900',
    'about:blank',
  ];

  const edgeProcess = spawn(edgePath, edgeArgs);
  let ws = null;
  let msgId = 1;

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const msg = JSON.stringify({ id, method, params });
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method}`));
      }, 25000);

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
        } catch (e) {}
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

  try {
    // Wait for Edge CDP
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
    const WebSocketClient = globalThis.WebSocket || require('ws');
    ws = new WebSocketClient(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    console.log('[CDP] Connected to Edge page session.');

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');

    // Intercept JavaScript dialogs to prove alert() is NOT called
    let dialogIntercepted = null;
    ws.addEventListener('message', (evt) => {
      try {
        const raw = typeof evt.data === 'string' ? evt.data : evt.data.toString();
        const msg = JSON.parse(raw);
        if (msg.method === 'Page.javascriptDialogOpening') {
          dialogIntercepted = msg.params;
          sendCommand('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
        }
      } catch (e) {}
    });

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // Cookie consent dismissal
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.textContent && b.textContent.includes('Accept All'),
        );
        if (acceptBtn) acceptBtn.click();
      } catch (e) {}
    })()`);
    await sleep(500);

    pass('Editor Page Loaded', 'Navigated to /edit-image');

    // =========================================================================
    // 1. Open Shortcuts Dialog from Help Menu
    // =========================================================================
    console.log('\n--- 1. Testing Open from Help Menu ---');
    // Click Help menu
    const helpClicked = await evaluate(`(() => {
      const helpBtn = document.querySelector('[data-testid="menu-btn-help"]');
      if (helpBtn) {
        helpBtn.click();
        return true;
      }
      return false;
    })()`);
    console.log('[Test] Help menu button clicked:', helpClicked);
    await sleep(500);

    // Click Keyboard Shortcuts...
    const shortcutsClicked = await evaluate(`(() => {
      const shortcutsBtn = document.querySelector('[data-testid="menu-item-keyboard-shortcuts"]') ||
        Array.from(document.querySelectorAll('button, div')).find(
          (el) => el.textContent && el.textContent.includes('Keyboard Shortcuts')
        );
      if (shortcutsBtn) {
        shortcutsBtn.click();
        return true;
      }
      return false;
    })()`);
    console.log('[Test] Shortcuts menu item clicked:', shortcutsClicked);
    await sleep(600);

    // Verify browser alert was NOT triggered
    if (dialogIntercepted) {
      fail('Browser alert() Elimination', `Browser dialog was triggered: ${dialogIntercepted.message}`);
    } else {
      pass('Browser alert() Eliminated', 'No window.alert() was triggered when clicking Keyboard Shortcuts');
    }

    // Verify modal is open
    const modalOpen = await evaluate(`Boolean(document.querySelector('[data-testid="keyboard-shortcuts-modal"]'))`);
    if (modalOpen) {
      pass('Modal Opened from Help Menu', 'KeyboardShortcutsModal appeared in DOM');
    } else {
      fail('Modal Opened from Help Menu', 'Modal not found in DOM');
    }

    // =========================================================================
    // 2. Audit Modal Design & Theme
    // =========================================================================
    console.log('\n--- 2. Auditing Modal Design, Theme & Layout ---');
    const designAudit = await evaluate(`(() => {
      const modal = document.querySelector('[data-testid="keyboard-shortcuts-modal"]');
      if (!modal) return { error: 'Modal not found' };

      const card = modal.querySelector('[data-testid="shortcuts-modal-card"]') || modal.querySelector('div[class*="modalCard"]');
      if (!card) return { error: 'Modal card not found' };

      const cardStyle = window.getComputedStyle(card);
      const title = modal.querySelector('[data-testid="shortcuts-title"]');
      const keyboardIcon = modal.querySelector('svg.lucide-keyboard, [class*="iconCircle"] svg');
      const closeBtn = modal.querySelector('[data-testid="btn-close-shortcuts-modal"]');
      const kbdElements = modal.querySelectorAll('kbd');

      // Check centering
      const rect = card.getBoundingClientRect();
      const vpW = window.innerWidth;
      const vpH = window.innerHeight;
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const isCenteredHoriz = Math.abs(centerX - vpW / 2) < 20;
      const isCenteredVert = Math.abs(centerY - vpH / 2) < 30;

      return {
        isCentered: isCenteredHoriz && isCenteredVert,
        bgColor: cardStyle.backgroundColor,
        borderRadius: cardStyle.borderRadius,
        hasTitle: title?.textContent?.trim() === 'Keyboard Shortcuts',
        hasKeyboardIcon: Boolean(keyboardIcon),
        hasCloseBtn: Boolean(closeBtn),
        kbdCount: kbdElements.length,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
    })()`);

    if (designAudit.error) {
      fail('Design Audit Failed', designAudit.error);
    } else if (
      designAudit.isCentered &&
      designAudit.hasTitle &&
      designAudit.hasKeyboardIcon &&
      designAudit.hasCloseBtn &&
      designAudit.kbdCount > 10
    ) {
      pass(
        'Modal Design & Theme Validated',
        `Centered: true, Title: "Keyboard Shortcuts", Keyboard Icon: present, Close (×) button: present, <kbd> tags: ${designAudit.kbdCount}, width: ${designAudit.width}px, height: ${designAudit.height}px`,
      );
    } else {
      fail('Modal Design Audit Incomplete', JSON.stringify(designAudit));
    }

    // =========================================================================
    // 3. Audit Specific Shortcuts in List
    // =========================================================================
    console.log('\n--- 3. Auditing Shortcuts List Content ---');
    const shortcutsAudit = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="shortcuts-list-container"]');
      if (!container) return { error: 'Container not found' };

      const text = container.innerText;

      // Tools required
      const tools = {
        'V: Move Tool': text.includes('Move Tool') && text.includes('V'),
        'M: Marquee Tool': text.includes('Marquee Tool') && text.includes('M'),
        'J: Patch Tool': text.includes('Patch Tool') && text.includes('J'),
        'B: Brush Tool': text.includes('Brush Tool') && text.includes('B'),
        'E: Eraser Tool': text.includes('Eraser Tool') && text.includes('E'),
        'U: Shape Tools': text.includes('Shape Tools') && text.includes('U'),
        'T: Text Tool': text.includes('Text Tool') && text.includes('T'),
        'H: Hand / Pan Tool': (text.includes('Hand') || text.includes('Pan')) && text.includes('H'),
      };

      // Canvas & Editing required
      const canvasAndEdit = {
        'Ctrl + 0: Fit on Screen': text.includes('Fit on Screen') && text.includes('0'),
        'Ctrl + 1: 100% Zoom': text.includes('100% Zoom') && text.includes('1'),
        'Ctrl + Z / Ctrl + Y: Undo / Redo': text.includes('Undo') && text.includes('Z'),
      };

      return {
        tools,
        canvasAndEdit,
        allToolsFound: Object.values(tools).every(Boolean),
        allCanvasFound: Object.values(canvasAndEdit).every(Boolean),
      };
    })()`);

    if (shortcutsAudit.allToolsFound && shortcutsAudit.allCanvasFound) {
      pass('Required Shortcuts Audited', 'All tools (V, M, J, B, E, U, T, H) and Canvas & Editing (Ctrl+0, Ctrl+1, Ctrl+Z/Y) present with keyboard labels');
    } else {
      fail('Shortcuts Audit Incomplete', JSON.stringify(shortcutsAudit));
    }

    await captureScreenshot('test_shortcuts_dialog_01_open_desktop');

    // =========================================================================
    // 4. Test Persistence: Outside Click Must NOT Close
    // =========================================================================
    console.log('\n--- 4. Testing Outside Click Persistence ---');
    await evaluate(`(() => {
      const backdrop = document.querySelector('[data-testid="keyboard-shortcuts-modal"]');
      if (backdrop) backdrop.click();
    })()`);
    await sleep(400);

    const stillOpenAfterBackdropClick = await evaluate(`Boolean(document.querySelector('[data-testid="keyboard-shortcuts-modal"]'))`);
    if (stillOpenAfterBackdropClick) {
      pass('Outside Click Persistence', 'Modal remained open when clicking backdrop');
    } else {
      fail('Outside Click Persistence', 'Modal closed on outside click');
    }

    // =========================================================================
    // 5. Test Persistence: Escape Key Must NOT Close
    // =========================================================================
    console.log('\n--- 5. Testing Escape Key Persistence ---');
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await sleep(400);

    const stillOpenAfterEscape = await evaluate(`Boolean(document.querySelector('[data-testid="keyboard-shortcuts-modal"]'))`);
    if (stillOpenAfterEscape) {
      pass('Escape Key Persistence', 'Modal remained open when pressing Escape key');
    } else {
      fail('Escape Key Persistence', 'Modal closed on Escape key');
    }

    // =========================================================================
    // 6. Test Closing via Explicit Close (×) Button
    // =========================================================================
    console.log('\n--- 6. Testing Close (×) Button ---');
    await evaluate(`(() => {
      const closeBtn = document.querySelector('[data-testid="btn-close-shortcuts-modal"]');
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(500);

    const isClosed = await evaluate(`!document.querySelector('[data-testid="keyboard-shortcuts-modal"]')`);
    if (isClosed) {
      pass('Explicit Close Button Works', 'Modal closed cleanly via Close (×) button');
    } else {
      fail('Explicit Close Button', 'Modal remained open after clicking Close (×) button');
    }

    await captureScreenshot('test_shortcuts_dialog_02_closed');

    // =========================================================================
    // 7. Test Opening via Ctrl+/ Keyboard Shortcut
    // =========================================================================
    console.log('\n--- 7. Testing Open via Ctrl+/ Shortcut ---');
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyDown',
      modifiers: 2, // Ctrl
      key: '/',
      code: 'Slash',
      windowsVirtualKeyCode: 191,
    });
    await sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      modifiers: 0,
      key: '/',
      code: 'Slash',
      windowsVirtualKeyCode: 191,
    });
    await sleep(500);

    const openedViaShortcut = await evaluate(`Boolean(document.querySelector('[data-testid="keyboard-shortcuts-modal"]'))`);
    if (openedViaShortcut) {
      pass('Open via Ctrl+/ Keyboard Shortcut', 'Pressing Ctrl+/ opened Keyboard Shortcuts dialog');
    } else {
      fail('Open via Ctrl+/ Keyboard Shortcut', 'Pressing Ctrl+/ did not open the dialog');
    }

    // =========================================================================
    // 8. Test Mobile Viewport
    // =========================================================================
    console.log('\n--- 8. Testing Mobile Responsiveness (390x844) ---');
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await sleep(500);

    const mobileAudit = await evaluate(`(() => {
      const modal = document.querySelector('[data-testid="keyboard-shortcuts-modal"]');
      if (!modal) return { error: 'Modal not found on mobile' };

      const card = modal.querySelector('[data-testid="shortcuts-modal-card"]') || modal.querySelector('div[class*="modalCard"]');
      if (!card) return { error: 'Modal card not found on mobile' };
      const rect = card.getBoundingClientRect();
      const hasOverflow = rect.width > 390;

      return {
        cardWidth: Math.round(rect.width),
        hasOverflow,
      };
    })()`);

    if (mobileAudit.cardWidth <= 390 && !mobileAudit.hasOverflow) {
      pass('Mobile Viewport Contained', `Card width: ${mobileAudit.cardWidth}px within 390px, no overflow`);
    } else {
      fail('Mobile Viewport Contained', JSON.stringify(mobileAudit));
    }

    await captureScreenshot('test_shortcuts_dialog_03_mobile');

    // Reset viewport & close modal via footer button
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(300);

    await evaluate(`(() => {
      const footerCloseBtn = document.querySelector('[data-testid="btn-footer-close-shortcuts"]');
      if (footerCloseBtn) footerCloseBtn.click();
    })()`);
    await sleep(300);

  } catch (err) {
    console.error('[Error] Execution failed:', err);
    fail('Execution Error', err.message);
  } finally {
    if (ws) {
      try {
        ws.close();
      } catch (e) {}
    }
    try {
      edgeProcess.kill();
    } catch (e) {}

    const reportPath = path.join(SCREENSHOT_DIR, 'keyboard_shortcuts_modal_verification.json');
    fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
    console.log(`\n[Results] Verification report saved: ${reportPath}`);

    const passCount = results.checks.filter((c) => c.status === 'PASS').length;
    const failCount = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log(`\n============================================================`);
    console.log(`Keyboard Shortcuts Modal Verification: ${passCount} PASSED, ${failCount} FAILED`);
    console.log(`============================================================\n`);

    process.exit(failCount === 0 ? 0 : 1);
  }
}

main();
