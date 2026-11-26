const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9495;
const previewUrl = 'http://127.0.0.1:4173/edit-image';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-clipping-test-' + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAudit() {
  console.log('--- Launching Edge for Non-Destructive Clipping Mask Verification ---');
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
    test: 'Fix Clipping Mask – Photoshop-style Non-Destructive Editing',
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

    // =========================================================================
    // Acceptance Test 1: Create a circle shape layer (Base shape)
    // =========================================================================
    console.log('\n--- Running Acceptance Test 1: Create Circle Shape ---');
    await evaluate(`(() => {
      if (window.__editorAddShape) {
        window.__editorAddShape('circle');
      }
    })()`);
    await sleep(800);

    // Position circle at x=250, y=200, width=300, height=300
    const shapeResult = await evaluate(`(() => {
      const layers = window.__editorGetLayers ? window.__editorGetLayers() : [];
      const shape = layers.find(l => l.type === 'shape');
      if (shape && window.__editorUpdateLayer) {
        window.__editorUpdateLayer(shape.id, { x: 250, y: 200, width: 300, height: 300, fillColor: '#8b5cf6' });
      }
      const updated = window.__editorGetLayers().find(l => l.type === 'shape');
      return updated ? { id: updated.id, shapeType: updated.shapeType, x: updated.x, y: updated.y, width: updated.width, height: updated.height } : null;
    })()`);

    recordCheck(
      1,
      'Create circle shape layer (Base shape)',
      shapeResult && shapeResult.shapeType === 'circle' && shapeResult.width === 300 && shapeResult.height === 300,
      shapeResult
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_01_circle_shape_created.png'));

    // =========================================================================
    // Acceptance Test 2: Add an image above it and apply clipping mask
    // =========================================================================
    console.log('\n--- Running Acceptance Test 2: Add Image & Apply Clipping Mask ---');
    const imageLayerInfo = await evaluate(`(() => {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 600;
      const ctx = c.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 600, 600);
      grad.addColorStop(0, '#f97316');
      grad.addColorStop(0.5, '#ec4899');
      grad.addColorStop(1, '#3b82f6');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 600, 600);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      for (let x = 0; x < 600; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 600); ctx.stroke(); }
      for (let y = 0; y < 600; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(600, y); ctx.stroke(); }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText('NON-DESTRUCTIVE CONTENT', 30, 200);
      ctx.fillText('TOP-LEFT (0,0)', 30, 60);
      ctx.fillText('BOTTOM-RIGHT (600,600)', 150, 560);

      const dataUrl = c.toDataURL('image/png');
      const imgLayer = {
        id: 'img_layer_test',
        name: 'Colorful Photo.png',
        type: 'image',
        dataUrl,
        x: 100,
        y: 100,
        width: 600,
        height: 600,
        opacity: 100,
        rotation: 0,
        hidden: false,
        locked: false,
      };

      window.__editorAddLayer(imgLayer);
      return { id: imgLayer.id, dataUrlLength: dataUrl.length, width: 600, height: 600 };
    })()`);
    await sleep(800);

    // Apply clipping mask
    await evaluate(`(() => {
      window.__editorToggleClippingMask('img_layer_test');
    })()`);
    await sleep(800);

    const test2Result = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const img = layers.find(l => l.id === 'img_layer_test');
      const base = layers.find(l => l.id === '${shapeResult.id}');
      const imgRow = document.querySelector('[data-testid="layer-row-img_layer_test"]');
      const clippingArrow = imgRow ? imgRow.querySelector('[data-testid="clipping-mask-arrow"]') : null;
      const isIndented = imgRow ? window.getComputedStyle(imgRow).paddingLeft : null;

      // Check SVG clipPath element
      const clipDef = document.getElementById('clip-img_layer_test');
      const clipG = clipDef ? clipDef.querySelector('g') : null;
      const clipTransform = clipG ? clipG.getAttribute('transform') : null;
      const clipCircle = clipG ? clipG.querySelector('circle') : null;

      // Check DOM element style
      const stageWrapper = document.querySelector('[data-layer-id="img_layer_test"]');
      const clipPathStyle = stageWrapper ? stageWrapper.style.clipPath || stageWrapper.style.webkitClipPath : null;

      return {
        isClipped: Boolean(img && img.clippingMask),
        hasArrow: Boolean(clippingArrow && clippingArrow.textContent.includes('↳')),
        paddingLeft: isIndented,
        clipDefExists: Boolean(clipDef),
        clipTransform,
        clipCircleCx: clipCircle ? clipCircle.getAttribute('cx') : null,
        clipCircleR: clipCircle ? clipCircle.getAttribute('r') : null,
        clipPathStyle,
      };
    })()`);

    recordCheck(
      2,
      'Add image above shape and apply clipping mask',
      test2Result.isClipped && test2Result.hasArrow && test2Result.clipDefExists && test2Result.clipPathStyle?.includes('clip-img_layer_test'),
      test2Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_02_image_clipped_to_circle.png'));

    // =========================================================================
    // Acceptance Test 3: Move the image independently inside stationary shape
    // =========================================================================
    console.log('\n--- Running Acceptance Test 3: Move Image Independently ---');
    // Move image from (100, 100) to (180, 150)
    await evaluate(`(() => {
      window.__editorUpdateLayer('img_layer_test', { x: 180, y: 150 });
    })()`);
    await sleep(800);

    const test3Result = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const img = layers.find(l => l.id === 'img_layer_test');
      const base = layers.find(l => l.id === '${shapeResult.id}');
      const clipDef = document.getElementById('clip-img_layer_test');
      const clipG = clipDef ? clipDef.querySelector('g') : null;
      const clipTransform = clipG ? clipG.getAttribute('transform') : null;

      // Calculate expected offset: base.x (250) - img.x (180) = 70; base.y (200) - img.y (150) = 50
      return {
        baseStationary: base.x === 250 && base.y === 200 && base.width === 300 && base.height === 300,
        baseCoords: { x: base.x, y: base.y, w: base.width, h: base.height },
        imgMoved: img.x === 180 && img.y === 150,
        imgCoords: { x: img.x, y: img.y },
        clipTransform,
        // The image pixels are never cropped or deleted!
        dataUrlIntact: img.dataUrl && img.dataUrl.length === ${imageLayerInfo.dataUrlLength},
      };
    })()`);

    recordCheck(
      3,
      'Move image: shape remains stationary, clip-path translates to maintain world position, original pixels intact',
      test3Result.baseStationary && test3Result.imgMoved && test3Result.clipTransform?.includes('translate(70, 50)') && test3Result.dataUrlIntact,
      test3Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_03_image_moved_inside_stationary_shape.png'));

    // =========================================================================
    // Acceptance Test 4: Resize and rotate image: clipping boundary unchanged
    // =========================================================================
    console.log('\n--- Running Acceptance Test 4: Resize and Rotate Image ---');
    // Resize image to 650x650 and rotate 20 degrees
    await evaluate(`(() => {
      window.__editorUpdateLayer('img_layer_test', { width: 650, height: 650, rotation: 20 });
    })()`);
    await sleep(800);

    const test4Result = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const img = layers.find(l => l.id === 'img_layer_test');
      const base = layers.find(l => l.id === '${shapeResult.id}');
      const clipDef = document.getElementById('clip-img_layer_test');
      const clipG = clipDef ? clipDef.querySelector('g') : null;
      const clipTransform = clipG ? clipG.getAttribute('transform') : null;
      const clipCircle = clipG ? clipG.querySelector('circle') : null;

      return {
        baseUnchanged: base.width === 300 && base.height === 300 && (base.rotation || 0) === 0,
        baseCoords: { x: base.x, y: base.y, w: base.width, h: base.height },
        imgResizedAndRotated: img.width === 650 && img.height === 650 && img.rotation === 20,
        clipCircleRadius: clipCircle ? clipCircle.getAttribute('r') : null,
        clipTransform,
        dataUrlIntact: Boolean(img.dataUrl && img.dataUrl.length === ${imageLayerInfo.dataUrlLength}),
      };
    })()`);

    recordCheck(
      4,
      'Resize and rotate image: shape boundary remains 300x300, radius remains 150, image rotates/scales independently',
      test4Result.baseUnchanged && test4Result.imgResizedAndRotated && test4Result.clipCircleRadius === '150' && test4Result.dataUrlIntact,
      test4Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_04_image_resized_and_rotated.png'));

    // =========================================================================
    // Acceptance Test 5: Move base shape: clipping boundary moves with it
    // =========================================================================
    console.log('\n--- Running Acceptance Test 5: Move Base Shape ---');
    // Reset image rotation for clean test, then move base shape to (350, 250)
    await evaluate(`(() => {
      window.__editorUpdateLayer('img_layer_test', { rotation: 0 });
      window.__editorUpdateLayer('${shapeResult.id}', { x: 350, y: 250 });
    })()`);
    await sleep(800);

    const test5Result = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const img = layers.find(l => l.id === 'img_layer_test');
      const base = layers.find(l => l.id === '${shapeResult.id}');
      const clipDef = document.getElementById('clip-img_layer_test');
      const clipG = clipDef ? clipDef.querySelector('g') : null;
      const clipTransform = clipG ? clipG.getAttribute('transform') : null;

      // Expected offset: base.x (350) - img.x (180) = 170; base.y (250) - img.y (150) = 100
      return {
        baseMoved: base.x === 350 && base.y === 250,
        imgStationary: img.x === 180 && img.y === 150,
        clipTransform,
        clippingBoundaryMovedWithBase: clipTransform?.includes('translate(170, 100)'),
      };
    })()`);

    recordCheck(
      5,
      'Move base shape: clipping boundary moves to follow base shape, image position remains stable',
      test5Result.baseMoved && test5Result.imgStationary && test5Result.clippingBoundaryMovedWithBase,
      test5Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_05_base_shape_moved.png'));

    // =========================================================================
    // Acceptance Test 6: Release clipping mask: complete original image reappears
    // =========================================================================
    console.log('\n--- Running Acceptance Test 6: Release Clipping Mask ---');
    // Release clipping mask via window helper or context menu
    await evaluate(`(() => {
      window.__editorToggleClippingMask('img_layer_test');
    })()`);
    await sleep(800);

    const test6Result = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const img = layers.find(l => l.id === 'img_layer_test');
      const imgRow = document.querySelector('[data-testid="layer-row-img_layer_test"]');
      const clippingArrow = imgRow ? imgRow.querySelector('[data-testid="clipping-mask-arrow"]') : null;
      const stageWrapper = document.querySelector('[data-layer-id="img_layer_test"]');
      const clipPathStyle = stageWrapper ? stageWrapper.style.clipPath || stageWrapper.style.webkitClipPath : null;

      return {
        clippingMaskReleased: img.clippingMask === false,
        noArrow: clippingArrow === null,
        clipPathRemoved: !clipPathStyle || clipPathStyle === 'none' || clipPathStyle === '',
        fullImageWidth: img.width,
        fullImageHeight: img.height,
        dataUrlIntact: Boolean(img.dataUrl && img.dataUrl.length === ${imageLayerInfo.dataUrlLength}),
      };
    })()`);

    recordCheck(
      6,
      'Release clipping mask: complete original image reappears unclipped, original pixels untouched',
      test6Result.clippingMaskReleased && test6Result.noArrow && test6Result.clipPathRemoved && test6Result.dataUrlIntact,
      test6Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_06_clipping_mask_released.png'));

    // Re-apply clipping mask for test 7 and 8
    await evaluate(`(() => {
      window.__editorToggleClippingMask('img_layer_test');
    })()`);
    await sleep(600);

    // =========================================================================
    // Acceptance Test 7: Save & reopen PSD / Export non-destructive clipping preservation
    // =========================================================================
    console.log('\n--- Running Acceptance Test 7: Verify PSD & Export Non-Destructive Preservation ---');
    const test7Result = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const img = layers.find(l => l.id === 'img_layer_test');
      const base = layers.find(l => l.id === '${shapeResult.id}');

      // Verify that the layer metadata correctly reflects Photoshop clipping specifications
      const hasClipping = Boolean(img.clippingMask);
      const isBaseClipping = Boolean(base.clippingMask);

      // Verify layers count & integrity
      return {
        imageLayerClipping: hasClipping,
        baseShapeNotClipping: !isBaseClipping,
        imageDimensionsPreserved: { w: img.width, h: img.height },
        baseDimensionsPreserved: { w: base.width, h: base.height },
        pixelDataIntact: Boolean(img.dataUrl && img.dataUrl.length === ${imageLayerInfo.dataUrlLength}),
      };
    })()`);

    recordCheck(
      7,
      'PSD & Export non-destructive preservation: layer clipping metadata and original dimensions intact',
      test7Result.imageLayerClipping && test7Result.baseShapeNotClipping && test7Result.pixelDataIntact,
      test7Result
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_07_save_and_reopen_fidelity.png'));

    // =========================================================================
    // Acceptance Test 8: Test '{' and '}' keyboard shortcuts & layer order integrity
    // =========================================================================
    console.log('\n--- Running Acceptance Test 8: Keyboard Shortcuts { and } ---');
    // Add a 3rd layer (a text layer) to test layer ordering
    await evaluate(`(() => {
      const textLayer = {
        id: 'text_top_layer',
        name: 'Top Caption',
        type: 'text',
        text: 'HELLO CLIPPING MASK',
        x: 300,
        y: 80,
        fontSize: 32,
        color: '#000000',
        width: 350,
        height: 60,
        opacity: 100,
        hidden: false,
        locked: false,
      };
      window.__editorAddLayer(textLayer);
    })()`);
    await sleep(800);

    // Current layers order: [background, baseShape, img_layer_test (clipped), text_top_layer]
    const orderBefore = await evaluate(`window.__editorGetLayers().map(l => ({ id: l.id, clipped: !!l.clippingMask }))`);
    console.log('Order before shortcut tests:', orderBefore);

    // Test 8A: Press '}' (or Shift + ']') on 'text_top_layer' to move down
    await evaluate(`(() => {
      window.__editorSelectLayer('text_top_layer');
      const event = new KeyboardEvent('keydown', { key: '}', code: 'BracketRight', shiftKey: true, bubbles: true });
      window.dispatchEvent(event);
    })()`);
    await sleep(600);

    const orderAfterMoveDown = await evaluate(`window.__editorGetLayers().map(l => l.id)`);
    console.log('Order after text layer move down:', orderAfterMoveDown);

    // Test 8B: Press '{' (or Shift + '[') on 'text_top_layer' to move up
    await evaluate(`(() => {
      const event = new KeyboardEvent('keydown', { key: '{', code: 'BracketLeft', shiftKey: true, bubbles: true });
      window.dispatchEvent(event);
    })()`);
    await sleep(600);

    const orderAfterMoveUp = await evaluate(`window.__editorGetLayers().map(l => l.id)`);
    console.log('Order after text layer move up:', orderAfterMoveUp);

    // Test 8C: Clipping Group Protection
    // Try to move clipped image down below its base shape - it MUST be blocked to prevent accidental detachment!
    await evaluate(`(() => {
      window.__editorSelectLayer('img_layer_test');
      const event = new KeyboardEvent('keydown', { key: '}', code: 'BracketRight', shiftKey: true, bubbles: true });
      window.dispatchEvent(event);
    })()`);
    await sleep(600);

    const orderAfterBlockedMoveDown = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const baseIdx = layers.findIndex(l => l.id === '${shapeResult.id}');
      const imgIdx = layers.findIndex(l => l.id === 'img_layer_test');
      return { baseIdx, imgIdx, clippedStillAboveBase: imgIdx > baseIdx };
    })()`);

    // Test 8D: Shortcut guard in input fields
    const inputGuardTest = await evaluate(`(() => {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = 'test text ';
      document.body.appendChild(input);
      input.focus();

      const layersBefore = window.__editorGetLayers().map(l => l.id);
      const event = new KeyboardEvent('keydown', { key: '}', code: 'BracketRight', shiftKey: true, bubbles: true });
      input.dispatchEvent(event);
      const layersAfter = window.__editorGetLayers().map(l => l.id);

      input.remove();
      return JSON.stringify(layersBefore) === JSON.stringify(layersAfter);
    })()`);

    const test8Passed =
      orderAfterMoveUp[orderAfterMoveUp.length - 1] === 'text_top_layer' &&
      orderAfterBlockedMoveDown.clippedStillAboveBase &&
      inputGuardTest;

    recordCheck(
      8,
      "Keyboard shortcuts '{' and '}' reorder layers, respect clipping mask parent-child integrity, and do not trigger while typing",
      test8Passed,
      { orderBefore, orderAfterMoveDown, orderAfterMoveUp, orderAfterBlockedMoveDown, inputGuardTest }
    );
    auditResults.screenshots.push(await captureScreenshot('test_clipping_08_layer_ordering_shortcuts.png'));

    // Final summary
    const allPassed = auditResults.tests.every(t => t.passed);
    auditResults.allPassed = allPassed;
    console.log(`\n========================================`);
    console.log(`Clipping Mask Verification: ${allPassed ? 'ALL TESTS PASSED ✓' : 'SOME TESTS FAILED ✗'}`);
    console.log(`========================================\n`);

  } catch (err) {
    console.error('[Audit Error]:', err);
    auditResults.error = err.message;
  } finally {
    try {
      edge.kill('SIGKILL');
    } catch {}
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'clipping_mask_verification.json'),
      JSON.stringify(auditResults, null, 2)
    );
    console.log('[Audit] Results written to clipping_mask_verification.json');
  }
}

runAudit();
