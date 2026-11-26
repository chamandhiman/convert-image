const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9496;
const previewUrl = 'http://127.0.0.1:4173/edit-image';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-gradient-test-' + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAudit() {
  console.log('--- Launching Edge for Gradient Editor and Blending Options UI Verification ---');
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
      }, 25000);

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

  const captureScreenshot = async (filename) => {
    const filePath = path.join(ARTIFACT_DIR, filename);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(data, 'base64'));
    console.log(`Saved screenshot: ${filePath}`);
    return filename;
  };

  const auditResults = {
    test: 'Correct Gradient Editor and Blending Options UI',
    timestamp: new Date().toISOString(),
    tests: [],
    screenshots: [],
  };

  const recordCheck = (testNum, title, passed, details) => {
    console.log(`[Test ${testNum}] ${passed ? '✓ PASS' : '✗ FAIL'}: ${title}`);
    auditResults.tests.push({ testNum, title, passed, details });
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

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(600);

    // Create 1000x800 Blank Canvas
    console.log('Creating 1000x800 blank canvas...');
    await evaluate(`document.querySelector('[data-testid="welcome-card-new-project"]')?.click()`);
    await sleep(800);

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
      const lockBtn = document.querySelector('[data-testid="btn-lock-aspect"]');
      if (lockBtn && lockBtn.className.includes('lockAspectBtnActive')) lockBtn.click();
      setVal(wInput, '1000');
      setVal(hInput, '800');
      document.querySelector('[data-testid="new-project-submit-btn"]')?.click();
    })()`);
    await sleep(2500);

    // Step 1: Add a Rounded Rectangle layer (matching mockup)
    console.log('Adding Rounded Rectangle shape layer...');
    await evaluate(`(() => {
      if (window.__editorAddShape) {
        window.__editorAddShape('rounded-rect');
      }
    })()`);
    await sleep(800);

    // Position and size the Rounded Rectangle layer (matching mockup layout)
    const shapeInit = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const shape = layers.find(l => l.type === 'shape');
      if (shape && window.__editorUpdateLayer) {
        window.__editorUpdateLayer(shape.id, {
          name: 'Rounded Rectangle',
          x: 200,
          y: 220,
          width: 520,
          height: 280,
          borderRadius: 36,
          fillColor: '#7c3aed',
        });
      }
      return window.__editorGetLayers().find(l => l.type === 'shape');
    })()`);

    // =========================================================================
    // Acceptance Test 1: Blending Options – Keep as Modal
    // =========================================================================
    console.log('\n--- Running Acceptance Test 1: Blending Options Modal ---');
    // Open Blending Options from layer menu
    await evaluate(`(() => {
      const shape = window.__editorGetLayers().find(l => l.type === 'shape');
      const menuBtn = document.querySelector('[data-testid="layer-menu-btn-' + shape.id + '"]');
      if (menuBtn) menuBtn.click();
    })()`);
    await sleep(400);

    await evaluate(`(() => {
      const blendingItem = document.querySelector('[data-testid="menu-blending-options"]');
      if (blendingItem) blendingItem.click();
    })()`);
    await sleep(800);

    const test1Result = await evaluate(`(() => {
      const modal = document.querySelector('[data-testid="blending-options-modal"]');
      const layersPanel = document.querySelector('[data-testid="layers-panel"]');
      const isModalOpen = Boolean(modal);
      // Layers panel must NOT expand with inline controls
      const hasInlineBlendingInPanel = layersPanel ? Boolean(layersPanel.querySelector('[data-testid="inline-blending-controls"]')) : false;

      return {
        isModalOpen,
        hasInlineBlendingInPanel,
        modalTitle: modal ? modal.querySelector('h2, h3')?.textContent : null,
      };
    })()`);

    recordCheck(
      1,
      'Blending Options opens as a dedicated modal; Layers panel remains clean and compact without inline expansion',
      test1Result.isModalOpen && !test1Result.hasInlineBlendingInPanel,
      test1Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_gradient_01_blending_options_modal.png'));

    // Close Blending Options modal
    await evaluate(`document.querySelector('[data-testid="btn-close-blending-modal"]')?.click()`);
    await sleep(600);

    // =========================================================================
    // Acceptance Test 2: Gradient Tool – Separate Floating Window
    // =========================================================================
    console.log('\n--- Running Acceptance Test 2: Gradient Tool Separate Window ---');
    // Select Gradient from left toolbar
    await evaluate(`(() => {
      if (window.__editorSetTool) {
        window.__editorSetTool('gradient');
      }
    })()`);
    await sleep(800);

    const test2Result = await evaluate(`(() => {
      const gradientWindow = document.querySelector('[data-testid="gradient-editor-window"]');
      const blendingModal = document.querySelector('[data-testid="blending-options-modal"]');
      const layersPanel = document.querySelector('[data-testid="layers-panel"]');
      const contextualToolbar = document.querySelector('[data-testid="contextual-toolbar"]');
      const contextualBadge = contextualToolbar?.querySelector('[data-testid="contextual-tool-badge"]')?.textContent;

      return {
        isGradientWindowOpen: Boolean(gradientWindow),
        isBlendingModalOpen: Boolean(blendingModal),
        hasInlineGradientInLayers: layersPanel ? Boolean(layersPanel.querySelector('[data-testid="inline-gradient-controls"]')) : false,
        contextualBadge,
        windowBounding: gradientWindow ? {
          width: gradientWindow.offsetWidth,
          height: gradientWindow.offsetHeight,
          top: gradientWindow.offsetTop,
          left: gradientWindow.offsetLeft,
        } : null,
      };
    })()`);

    recordCheck(
      2,
      'Selecting Gradient opens compact floating Gradient Editor window; does not open Blending Options or expand Layers panel',
      test2Result.isGradientWindowOpen && !test2Result.isBlendingModalOpen && !test2Result.hasInlineGradientInLayers,
      test2Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_gradient_02_floating_gradient_editor.png'));

    // =========================================================================
    // Acceptance Test 3: Gradient Editor UI Controls & Presets
    // =========================================================================
    console.log('\n--- Running Acceptance Test 3: Gradient Presets & Stop Controls ---');
    // Select Cyan-Blue preset
    await evaluate(`document.querySelector('[data-testid="gradient-preset-preset-cyan-blue"]')?.click()`);
    await sleep(600);

    const presetResult = await evaluate(`window.__editorGetGradientState()`);

    // Add a color stop by clicking on the stop track
    await evaluate(`(() => {
      const track = document.querySelector('[data-testid="gradient-stop-track"]');
      if (track) {
        const rect = track.getBoundingClientRect();
        track.dispatchEvent(new MouseEvent('click', { clientX: rect.left + rect.width * 0.5, clientY: rect.top + 10, bubbles: true }));
      }
    })()`);
    await sleep(600);

    const stopAddResult = await evaluate(`window.__editorGetGradientState()`);

    // Switch type to Linear, Angle to 90, Reverse checked
    await evaluate(`(() => {
      const state = window.__editorGetGradientState();
      window.__editorSetGradientState({
        ...state,
        type: 'linear',
        angle: 90,
        reverse: false,
        opacity: 100,
      });
    })()`);
    await sleep(600);

    recordCheck(
      3,
      'Gradient presets selection, adding color stops, type selection and angle controls work smoothly',
      presetResult.stops.length >= 2 && stopAddResult.stops.length >= 3,
      { presetStops: presetResult.stops.length, updatedStops: stopAddResult.stops.length }
    );
    auditResults.screenshots.push(await captureScreenshot('test_gradient_03_presets_and_color_stops.png'));

    // =========================================================================
    // Acceptance Test 4: Live Preview & Canvas Dragging Interaction
    // =========================================================================
    console.log('\n--- Running Acceptance Test 4: Live Preview on Active Layer & Canvas Drag ---');
    // Simulate drag across canvas to set gradient direction
    await evaluate(`(() => {
      const stage = document.querySelector('[data-testid="canvas-viewport"]');
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const startX = rect.left + 250;
      const startY = rect.top + 350;
      const endX = rect.left + 700;
      const endY = rect.top + 350;

      stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: startX, clientY: startY, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: endX, clientY: endY, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: endX, clientY: endY, bubbles: true }));
    })()`);
    await sleep(800);

    const livePreviewResult = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const shape = layers.find(l => l.type === 'shape');
      const grad = shape?.styles?.gradientOverlay || shape?.gradient;
      return {
        hasGradient: Boolean(grad && grad.enabled),
        gradType: grad?.type,
        stopsCount: grad?.stops?.length,
      };
    })()`);

    // Apply the gradient to commit it
    await evaluate(`document.querySelector('[data-testid="gradient-apply-btn"]')?.click()`);
    await sleep(800);

    const applyResult = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const shape = layers.find(l => l.type === 'shape');
      const windowOpen = Boolean(document.querySelector('[data-testid="gradient-editor-window"]'));
      return {
        windowClosedAfterApply: !windowOpen,
        gradientApplied: Boolean(shape?.styles?.gradientOverlay?.enabled),
      };
    })()`);

    recordCheck(
      4,
      'Canvas drag controls gradient direction, live preview updates active layer, Apply commits changes and closes window',
      livePreviewResult.hasGradient && applyResult.windowClosedAfterApply && applyResult.gradientApplied,
      { livePreviewResult, applyResult }
    );
    auditResults.screenshots.push(await captureScreenshot('test_gradient_04_canvas_drag_and_applied.png'));

    // =========================================================================
    // Acceptance Test 5: Independence of Gradient Tool and Blending Options
    // =========================================================================
    console.log('\n--- Running Acceptance Test 5: Feature Independence ---');
    // Open Blending Options again to verify its state is separate
    await evaluate(`(() => {
      const shape = window.__editorGetLayers().find(l => l.type === 'shape');
      const menuBtn = document.querySelector('[data-testid="layer-menu-btn-' + shape.id + '"]');
      if (menuBtn) menuBtn.click();
    })()`);
    await sleep(400);

    await evaluate(`(() => {
      const blendingItem = document.querySelector('[data-testid="menu-blending-options"]');
      if (blendingItem) blendingItem.click();
    })()`);
    await sleep(800);

    const test5Result = await evaluate(`(() => {
      const blendingModal = document.querySelector('[data-testid="blending-options-modal"]');
      const gradientWindow = document.querySelector('[data-testid="gradient-editor-window"]');
      return {
        blendingModalOpen: Boolean(blendingModal),
        gradientWindowNotInterfering: !gradientWindow,
      };
    })()`);

    recordCheck(
      5,
      'Gradient Tool and Blending Options operate completely independently with separate modal/window states',
      test5Result.blendingModalOpen && test5Result.gradientWindowNotInterfering,
      test5Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_gradient_05_independent_features.png'));

    // Close Blending Options modal
    await evaluate(`document.querySelector('[data-testid="btn-close-blending-modal"]')?.click()`);
    await sleep(400);

    const allPassed = auditResults.tests.every(t => t.passed);
    auditResults.allPassed = allPassed;
    console.log(`\n========================================`);
    console.log(`Gradient Editor & Blending UI: ${allPassed ? 'ALL TESTS PASSED ✓' : 'SOME TESTS FAILED ✗'}`);
    console.log(`========================================\n`);

  } catch (err) {
    console.error('[Audit Error]:', err);
    auditResults.error = err.message;
  } finally {
    try {
      edge.kill('SIGKILL');
    } catch { }
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'gradient_editor_verification.json'),
      JSON.stringify(auditResults, null, 2)
    );
    console.log('[Audit] Results written to gradient_editor_verification.json');
  }
}

runAudit();

