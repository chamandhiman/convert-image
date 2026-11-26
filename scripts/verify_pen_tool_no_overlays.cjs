/**
 * Verification Script: Ensure all Pen Tool instruction cards and cheatsheet overlays are removed from canvas.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9492;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-pen-clean-' + Date.now());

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
  console.log('[Test] Launching Edge to verify clean canvas with Pen Tool...');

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
        } catch (e) {
          // ignore unrelated message parsing errors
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
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async function captureScreenshot(filename) {
    const res = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const outPath = path.join(SCREENSHOT_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`[Screenshot Saved]: ${filename}`);
    results.screenshots.push(filename);
  }

  try {
    let pageTarget = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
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

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));

    await sendCommand('Page.enable');
    await sendCommand('Runtime.enable');
    await sendCommand('DOM.enable');

    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log(`Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(4000);

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(600);

    // Create blank document
    let hasNewProjectCard = await evaluate(`!!document.querySelector('[data-testid="welcome-card-new-project"]')`);
    if (hasNewProjectCard) {
      await evaluate(`document.querySelector('[data-testid="welcome-card-new-project"]').click()`);
      await sleep(800);
      await evaluate(`document.querySelector('[data-testid="new-project-submit-btn"]')?.click()`);
      await sleep(2500);
    }

    const hasCanvas = await evaluate(`Boolean(document.querySelector('[data-canvas-stage="true"]'))`);
    if (hasCanvas) {
      pass('Canvas Initialized and Loaded');
    } else {
      fail('Canvas Initialized and Loaded');
    }

    // 1. Select Pen Tool (P)
    console.log('[Test] Selecting Pen Tool...');
    await evaluate(`
      (function() {
        const penBtn = document.querySelector('[data-testid="tool-pen"]') ||
                       document.querySelector('[data-tool-id="pen"]');
        if (penBtn) penBtn.click();
      })()
    `);
    await sleep(500);

    // 2. Check Pen Tool icon tooltip
    const penTooltip = await evaluate(`
      (function() {
        const penBtn = document.querySelector('[data-testid="tool-pen"]') ||
                       document.querySelector('[data-tool-id="pen"]');
        return penBtn?.getAttribute('title') || '';
      })()
    `);

    if (penTooltip.includes('Pen Tool') && penTooltip.includes('Ctrl+Enter')) {
      pass('Pen Tool Icon Has Informative Tooltip (Hover Help)', penTooltip);
    } else {
      fail('Pen Tool Icon Has Informative Tooltip', penTooltip);
    }

    // 3. Verify Canvas Overlays are Completely Gone
    console.log('[Test] Checking that instruction cards are absent from the canvas...');
    const overlayStatus = await evaluate(`
      (function() {
        const shortcutsCard = document.querySelector('[data-testid="pen-shortcuts-card"]');
        const checklistCard = document.querySelector('[data-testid="pen-guide-checklist"]');
        const allText = document.body.innerText;

        const hasShortcutCardInDOM = Boolean(shortcutsCard);
        const hasChecklistInDOM = Boolean(checklistCard);
        const hasCardText = allText.includes('Pen tool creates a filled shape by default') ||
                            allText.includes('Fill with Foreground Color') ||
                            allText.includes('Set opacity (10% – 100%)');

        return {
          hasShortcutCardInDOM,
          hasChecklistInDOM,
          hasCardText,
        };
      })()
    `);

    if (!overlayStatus.hasShortcutCardInDOM) {
      pass('Keyboard Shortcuts Cheatsheet Card Removed from Canvas');
    } else {
      fail('Keyboard Shortcuts Cheatsheet Card Removed from Canvas', 'Card still present in DOM');
    }

    if (!overlayStatus.hasChecklistInDOM) {
      pass('Pen Tool Feature Checklist Guide Card Removed from Canvas');
    } else {
      fail('Pen Tool Feature Checklist Guide Card Removed from Canvas', 'Card still present in DOM');
    }

    if (!overlayStatus.hasCardText) {
      pass('No Instruction or Tutorial Text Rendered on Document Canvas');
    } else {
      fail('No Instruction or Tutorial Text Rendered on Document Canvas', 'Unwanted text found in document');
    }

    await captureScreenshot('test_pen_clean_canvas_no_instruction_overlays.png');

    // 4. Verify Pen Tool Path Drawing Works
    console.log('[Test] Drawing vector shape path with Pen Tool...');
    await evaluate(`
      (function() {
        const stage = document.querySelector('[data-canvas-stage="true"]');
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        stage.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: centerX - 100, clientY: centerY - 100 }));
        stage.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: centerX - 100, clientY: centerY - 100 }));
      })()
    `);
    await sleep(250);

    await evaluate(`
      (function() {
        const stage = document.querySelector('[data-canvas-stage="true"]');
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        stage.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: centerX + 100, clientY: centerY - 100 }));
        stage.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: centerX + 100, clientY: centerY - 100 }));
      })()
    `);
    await sleep(250);

    await evaluate(`
      (function() {
        const stage = document.querySelector('[data-canvas-stage="true"]');
        if (!stage) return;
        const rect = stage.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        stage.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: centerX, clientY: centerY + 100 }));
        stage.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: centerX, clientY: centerY + 100 }));
      })()
    `);
    await sleep(250);

    const drawingActive = await evaluate(`
      (function() {
        const overlay = document.querySelector('[data-testid="vector-path-overlay"]');
        const nodes = document.querySelectorAll('[data-testid^="anchor-node-"]');
        const shortcutsCard = document.querySelector('[data-testid="pen-shortcuts-card"]');
        const checklistCard = document.querySelector('[data-testid="pen-guide-checklist"]');

        return {
          hasOverlay: Boolean(overlay),
          nodeCount: nodes.length,
          hasShortcuts: Boolean(shortcutsCard),
          hasChecklist: Boolean(checklistCard),
        };
      })()
    `);

    if (drawingActive.hasOverlay && drawingActive.nodeCount >= 3) {
      pass('Pen Tool Drawing Active & Creates Anchor Nodes', `Nodes: ${drawingActive.nodeCount}`);
    } else {
      fail('Pen Tool Drawing Active & Creates Anchor Nodes', JSON.stringify(drawingActive));
    }

    if (!drawingActive.hasShortcuts && !drawingActive.hasChecklist) {
      pass('No Instruction Overlays Appear During Active Pen Path Drawing');
    } else {
      fail('No Instruction Overlays Appear During Active Pen Path Drawing', 'Cards appeared while drawing');
    }

    await captureScreenshot('test_pen_drawing_active_no_cards.png');

    // 5. Final Summary
    console.log('\n==================================================');
    console.log('   PEN TOOL INSTRUCTION OVERLAY AUDIT SUMMARY');
    console.log('==================================================');
    const passes = results.checks.filter((c) => c.status === 'PASS').length;
    const fails = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log(`Passed: ${passes} / ${results.checks.length}`);
    console.log(`Failed: ${fails} / ${results.checks.length}`);

    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'pen_tool_no_overlays_verification.json'),
      JSON.stringify(results, null, 2)
    );

  } catch (err) {
    console.error('[Verification Error]:', err);
    fail('Execution error', err.message);
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) { }
  }
}

main().catch(console.error);
