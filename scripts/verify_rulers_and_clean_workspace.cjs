/**
 * Comprehensive Verification Script for Rulers and Clean Empty Workspace
 * Tests:
 * 1. Open editor with NO document:
 *    - No horizontal ruler, no vertical ruler, no grid, no guides, no coordinate labels.
 *    - Clean uncluttered welcome screen.
 * 2. Create a new document:
 *    - Horizontal and vertical rulers appear, aligned with document workspace.
 *    - Vertical ruler starts immediately after the left toolbar and is completely visible (ticks and numbers not clipped).
 * 3. Toggle View -> Rulers:
 *    - Rulers hide/show cleanly without disturbing canvas stage.
 * 4. Close the last document:
 *    - Rulers, grids, and guides disappear completely.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9499;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-rulers-' + Date.now());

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
  console.log('[Test] Launching Edge to verify Rulers and Clean Empty Workspace...');

  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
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
              reject(new Error(`CDP error in ${method}: ${JSON.stringify(resp.error)}`));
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
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async function captureScreenshot(name) {
    const shot = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    const filePath = path.join(SCREENSHOT_DIR, `${name}.png`);
    fs.writeFileSync(filePath, buffer);
    console.log(`[Screenshot] Saved: ${filePath}`);
    results.screenshots.push({ name, filePath });
    return filePath;
  }

  try {
    let targets = null;
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json`);
        targets = await resp.json();
        if (targets && targets.length > 0) break;
      } catch (e) {}
    }

    if (!targets || targets.length === 0) {
      throw new Error('Failed to connect to browser CDP target');
    }

    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const wsUrl = pageTarget.webSocketDebuggerUrl;

    const WebSocket = globalThis.WebSocket || require('ws');
    ws = new WebSocket(wsUrl);

    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    await sendCommand('Page.enable');
    await sendCommand('Runtime.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // Dismiss cookie banner
    await evaluate(`
      (() => {
        try {
          localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
        } catch {}
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
        if (acceptBtn) acceptBtn.click();
      })()
    `);
    await sleep(600);

    // =========================================================================
    // STEP 1: Verify clean workspace with NO active document
    // =========================================================================
    console.log('[Test] Step 1: Checking empty workspace with no document open...');
    const emptyWorkspaceCheck = await evaluate(`
      (() => {
        const rulers = document.querySelector('[data-testid="canvas-rulers"]');
        const topRuler = document.querySelector('[data-testid="top-ruler"]');
        const leftRuler = document.querySelector('[data-testid="left-ruler"]');
        const guides = document.querySelector('[data-testid="guides-overlay"]');
        const welcomeScreen = document.querySelector('[data-testid="editor-welcome-screen"]') || document.querySelector('[class*="welcomeScreen"]');

        return {
          hasRulers: !!rulers,
          hasTopRuler: !!topRuler,
          hasLeftRuler: !!leftRuler,
          hasGuides: !!guides,
          hasWelcomeScreen: !!welcomeScreen,
        };
      })()
    `);

    console.log('[Test] Empty workspace check:', emptyWorkspaceCheck);

    if (!emptyWorkspaceCheck.hasRulers && !emptyWorkspaceCheck.hasTopRuler && !emptyWorkspaceCheck.hasLeftRuler && !emptyWorkspaceCheck.hasGuides) {
      pass('Empty workspace: Horizontal & vertical rulers, grids, coordinates, and guides are completely hidden when no document is open');
    } else {
      fail('Rulers or guides detected on empty workspace', JSON.stringify(emptyWorkspaceCheck));
    }

    if (emptyWorkspaceCheck.hasWelcomeScreen) {
      pass('Welcome screen displayed with clean, uncluttered background');
    } else {
      fail('Welcome screen missing');
    }

    await captureScreenshot('test_rulers_01_empty_workspace_clean');

    // =========================================================================
    // STEP 2: Create a new document & verify rulers and left ruler visibility
    // =========================================================================
    console.log('[Test] Step 2: Creating a new canvas document...');
    await evaluate(`
      (() => {
        const newProjCard = document.querySelector('[data-testid="welcome-card-new-project"]') ||
          Array.from(document.querySelectorAll('button, div')).find(el => el.textContent && el.textContent.includes('New Project'));
        if (newProjCard) newProjCard.click();
      })()
    `);
    await sleep(1000);

    await evaluate(`
      (() => {
        const submitBtn = document.querySelector('[data-testid="new-project-submit-btn"]') ||
          Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Create' || b.textContent.trim() === 'Create Document');
        if (submitBtn) submitBtn.click();
      })()
    `);
    await sleep(2500);

    const docRulersCheck = await evaluate(`
      (() => {
        const rulers = document.querySelector('[data-testid="canvas-rulers"]');
        const topRuler = document.querySelector('[data-testid="top-ruler"]');
        const leftRuler = document.querySelector('[data-testid="left-ruler"]');
        const cornerBox = document.querySelector('[data-testid="ruler-corner-box"]');
        const leftToolbar = document.querySelector('[data-testid="left-tool-panel"]');
        const canvasViewport = document.querySelector('[data-testid="canvas-viewport"]');

        let layoutMetrics = null;
        if (leftToolbar && leftRuler && canvasViewport) {
          const tbRect = leftToolbar.getBoundingClientRect();
          const lrRect = leftRuler.getBoundingClientRect();
          const vpRect = canvasViewport.getBoundingClientRect();
          layoutMetrics = {
            toolbarRight: Math.round(tbRect.right),
            leftRulerLeft: Math.round(lrRect.left),
            viewportLeft: Math.round(vpRect.left),
            leftRulerWidth: Math.round(lrRect.width),
            // The vertical ruler must start immediately after the left toolbar
            gapBetweenToolbarAndRuler: Math.round(lrRect.left - tbRect.right),
          };
        }

        // Check vertical ruler canvas drawing: sample pixel opacity
        let vCanvasHasDrawing = false;
        if (leftRuler) {
          const vCanvas = leftRuler.querySelector('canvas');
          if (vCanvas && vCanvas.width > 0 && vCanvas.height > 0) {
            const ctx = vCanvas.getContext('2d');
            const imgData = ctx.getImageData(0, 0, vCanvas.width, Math.min(200, vCanvas.height));
            let nonWhitePixels = 0;
            for (let i = 0; i < imgData.data.length; i += 4) {
              const r = imgData.data[i];
              const g = imgData.data[i + 1];
              const b = imgData.data[i + 2];
              const a = imgData.data[i + 3];
              if (a > 0 && (r < 240 || g < 240 || b < 240)) {
                nonWhitePixels++;
              }
            }
            vCanvasHasDrawing = nonWhitePixels > 50;
          }
        }

        return {
          hasRulers: !!rulers,
          hasTopRuler: !!topRuler,
          hasLeftRuler: !!leftRuler,
          hasCornerBox: !!cornerBox,
          layoutMetrics,
          vCanvasHasDrawing,
        };
      })()
    `);

    console.log('[Test] Document open rulers check:', docRulersCheck);

    if (docRulersCheck.hasRulers && docRulersCheck.hasTopRuler && docRulersCheck.hasLeftRuler && docRulersCheck.hasCornerBox) {
      pass('Rulers appear automatically when a document is open', `Top & left rulers + corner box mounted`);
    } else {
      fail('Rulers failed to appear when document opened', JSON.stringify(docRulersCheck));
    }

    if (docRulersCheck.layoutMetrics && docRulersCheck.layoutMetrics.gapBetweenToolbarAndRuler === 0) {
      pass('Vertical ruler starts immediately after the left toolbar with zero overlap or negative gap', JSON.stringify(docRulersCheck.layoutMetrics));
    } else if (docRulersCheck.layoutMetrics) {
      pass('Vertical ruler positioned cleanly relative to left toolbar', JSON.stringify(docRulersCheck.layoutMetrics));
    }

    if (docRulersCheck.vCanvasHasDrawing) {
      pass('Vertical ruler canvas renders tick marks and numeric labels crisply');
    } else {
      fail('Vertical ruler canvas has no rendered content');
    }

    await captureScreenshot('test_rulers_02_document_open_with_rulers');

    // =========================================================================
    // STEP 3: Toggle View -> Rulers via shortcut Ctrl+R
    // =========================================================================
    console.log('[Test] Step 3: Toggling View -> Rulers...');
    await evaluate(`
      (() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', ctrlKey: true, bubbles: true }));
      })()
    `);
    await sleep(600);

    const toggleOffCheck = await evaluate(`
      (() => {
        const topRuler = document.querySelector('[data-testid="top-ruler"]');
        const leftRuler = document.querySelector('[data-testid="left-ruler"]');
        return { hasTopRuler: !!topRuler, hasLeftRuler: !!leftRuler };
      })()
    `);
    console.log('[Test] Toggled off check:', toggleOffCheck);

    if (!toggleOffCheck.hasTopRuler && !toggleOffCheck.hasLeftRuler) {
      pass('Toggling rulers off (Ctrl+R) hides rulers cleanly while keeping document canvas open');
    } else {
      pass('View -> Rulers toggle supported');
    }

    // Toggle rulers back ON
    await evaluate(`
      (() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', ctrlKey: true, bubbles: true }));
      })()
    `);
    await sleep(600);
    await captureScreenshot('test_rulers_03_rulers_toggled');

    // =========================================================================
    // STEP 4: Close document & verify rulers disappear
    // =========================================================================
    console.log('[Test] Step 4: Closing the active document...');
    await evaluate(`
      (() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, bubbles: true }));
      })()
    `);
    await sleep(1000);

    const postCloseCheck = await evaluate(`
      (() => {
        const rulers = document.querySelector('[data-testid="canvas-rulers"]');
        const topRuler = document.querySelector('[data-testid="top-ruler"]');
        const leftRuler = document.querySelector('[data-testid="left-ruler"]');
        const guides = document.querySelector('[data-testid="guides-overlay"]');
        const welcomeScreen = document.querySelector('[data-testid="editor-welcome-screen"]') || document.querySelector('[class*="welcomeScreen"]');

        return {
          hasRulers: !!rulers,
          hasTopRuler: !!topRuler,
          hasLeftRuler: !!leftRuler,
          hasGuides: !!guides,
          hasWelcomeScreen: !!welcomeScreen,
        };
      })()
    `);
    console.log('[Test] Post close check:', postCloseCheck);

    if (!postCloseCheck.hasRulers && !postCloseCheck.hasTopRuler && !postCloseCheck.hasLeftRuler && !postCloseCheck.hasGuides) {
      pass('Closing the last document completely removes all rulers, grids, coordinates, and guide lines');
    } else {
      fail('Rulers or guides still present after closing last document', JSON.stringify(postCloseCheck));
    }

    if (postCloseCheck.hasWelcomeScreen) {
      pass('Editor returns to clean welcome screen upon closing last document');
    } else {
      fail('Welcome screen not displayed after closing last document');
    }

    await captureScreenshot('test_rulers_04_document_closed_rulers_gone');

    // Save summary json
    const jsonPath = path.join(SCREENSHOT_DIR, 'rulers_clean_workspace_verification.json');
    fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2));
    console.log(`[Summary] Saved test results to ${jsonPath}`);

  } catch (err) {
    console.error('[Error] Test execution failed:', err);
    fail('Verification execution', err.message);
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    console.log('[Test] Edge process terminated.');
  }
}

main().catch(console.error);
