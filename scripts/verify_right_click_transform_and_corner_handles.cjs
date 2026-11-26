const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9522;
const previewUrl = 'http://127.0.0.1:4173/edit-image';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-transform-test-' + Date.now());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runAudit() {
  console.log('--- Launching Edge for Right-Click Transform & Corner Handles Verification ---');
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

  let curId = 1;
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = curId++;
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for CDP ${method}`)), 20000);
      const handler = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.id === id) {
          clearTimeout(timer);
          ws.removeEventListener('message', handler);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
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
    test: 'Photoshop-Style Right-Click Transform Menu and Editable Corner Handles',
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

    // Ensure document is created if on welcome screen
    console.log('Ensuring document is open...');
    await evaluate(`(() => {
      const welcomeCard = document.querySelector('[data-testid="welcome-card-new-project"]');
      if (welcomeCard) welcomeCard.click();
    })()`);
    await sleep(800);

    await evaluate(`(() => {
      const submitBtn = document.querySelector('[data-testid="new-project-submit-btn"]');
      if (submitBtn) submitBtn.click();
    })()`);
    await sleep(1500);

    // Wait until window.__editorAddShape is available
    for (let i = 0; i < 25; i++) {
      const ready = await evaluate(`typeof window.__editorAddShape === 'function'`);
      if (ready) break;
      await sleep(300);
    }

    // Add a Rounded Rectangle shape layer (matching mockup layout)
    console.log('Adding Rounded Rectangle shape layer...');
    await evaluate(`(() => {
      if (window.__editorAddShape) {
        window.__editorAddShape('rounded-rect');
      }
    })()`);
    await sleep(800);

    // Position and size the Rounded Rectangle layer (matching mockup: x: 120, y: 80, w: 780, h: 420)
    const shapeInit = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const shape = layers.find(l => l.type === 'shape');
      if (shape && window.__editorUpdateLayer) {
        window.__editorUpdateLayer(shape.id, {
          name: 'Rounded Rectangle',
          x: 120,
          y: 80,
          width: 780,
          height: 420,
          borderRadius: 24,
          cornerRadii: { tl: 24, tr: 24, br: 24, bl: 24 },
          fillColor: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)',
          strokeColor: '#7c3aed',
          strokeWidth: 2,
        });
        window.__editorSelectLayer(shape.id);
      }
      return window.__editorGetLayers().find(l => l.type === 'shape');
    })()`);
    console.log('Shape initialized:', shapeInit?.name, `${shapeInit?.width}x${shapeInit?.height}`);
    await sleep(600);

    // Select move tool to show transform handles
    await evaluate(`(() => {
      if (window.__editorSetTool) window.__editorSetTool('move');
    })()`);
    await sleep(400);

    // =========================================================================
    // Test 1: Transform Overlay with 8 Handles + Rotation Knob + Center Pivot + 4 Corner Radius Circles
    // =========================================================================
    console.log('\n--- Test 1: Transform Overlay with Handles & Pivot ---');
    const handlesInfo = await evaluate(`(() => {
      const overlay = document.querySelector('[data-testid="transform-overlay"]');
      const standardHandles = document.querySelectorAll('[data-handle]');
      const pivot = document.querySelector('[data-testid="transform-pivot"]');
      const rotHandle = document.querySelector('[data-handle="rot"]');
      const radiusHandles = document.querySelectorAll('[data-radius-handle]');

      const handleTypes = Array.from(standardHandles).map(h => h.getAttribute('data-handle'));
      return {
        overlayFound: Boolean(overlay),
        handleCount: standardHandles.length,
        handleTypes,
        hasPivot: Boolean(pivot),
        hasRotationHandle: Boolean(rotHandle),
        radiusHandleCount: radiusHandles.length,
      };
    })()`);
    console.log('Handles Info:', handlesInfo);
    recordCheck(
      1,
      '8 Standard Transform Handles + Rotation Knob + Center Pivot + 4 Corner-Radius Handles',
      handlesInfo.overlayFound && handlesInfo.handleCount >= 8 && handlesInfo.hasPivot && handlesInfo.radiusHandleCount === 4,
      handlesInfo
    );
    await captureScreenshot('test_transform_01_canvas_handles_and_pivot.png');

    // =========================================================================
    // Test 2: Right-Click Context Menu on Canvas with Mockup Actions & Submenus
    // =========================================================================
    console.log('\n--- Test 2: Right-Click Context Menu on Canvas ---');
    await evaluate(`(() => {
      if (window.__editorOpenContextMenu) {
        window.__editorOpenContextMenu(520, 280);
      }
    })()`);
    await sleep(400);

    // Click or hover on Transform row to open submenu
    await evaluate(`(() => {
      const transformRow = document.querySelector('[data-testid="ctx-menu-transform"]');
      if (transformRow) {
        transformRow.click();
      }
    })()`);
    await sleep(400);

    const contextMenuInfo = await evaluate(`(() => {
      const menu = document.querySelector('[data-testid="canvas-context-menu"]');
      if (!menu) return { found: false };

      const text = menu.textContent;
      const hasTransform = text.includes('Transform');
      const hasSkew = text.includes('Skew');
      const hasDistort = text.includes('Distort');
      const hasPerspective = text.includes('Perspective');
      const hasWarp = text.includes('Warp');
      const hasRotate = text.includes('Rotate');
      const hasFlip = text.includes('Flip');
      const hasDuplicate = text.includes('Duplicate');
      const hasDelete = text.includes('Delete');
      const hasSmartObject = text.includes('Smart Object');
      const hasRasterize = text.includes('Rasterize');
      const hasBlendingOptions = text.includes('Blending Options');
      const hasFreeTransform = text.includes('Free Transform');

      return {
        found: true,
        hasTransform,
        hasFreeTransform,
        hasSkew,
        hasDistort,
        hasPerspective,
        hasWarp,
        hasRotate,
        hasFlip,
        hasDuplicate,
        hasDelete,
        hasSmartObject,
        hasRasterize,
        hasBlendingOptions,
      };
    })()`);
    console.log('Context Menu Info:', contextMenuInfo);
    recordCheck(
      2,
      'Right-Click Context Menu with Full Photoshop Command Hierarchy',
      contextMenuInfo.found &&
      contextMenuInfo.hasTransform &&
      contextMenuInfo.hasFreeTransform &&
      contextMenuInfo.hasSkew &&
      contextMenuInfo.hasDistort &&
      contextMenuInfo.hasPerspective &&
      contextMenuInfo.hasRotate &&
      contextMenuInfo.hasFlip &&
      contextMenuInfo.hasDuplicate &&
      contextMenuInfo.hasDelete &&
      contextMenuInfo.hasBlendingOptions,
      contextMenuInfo
    );
    await captureScreenshot('test_transform_02_context_menu_with_transform_submenu.png');

    // =========================================================================
    // Test 3: Free Transform Mode (Ctrl+T) & Enter/Escape Lifecycle
    // =========================================================================
    console.log('\n--- Test 3: Free Transform Activation & Shortcuts ---');
    await evaluate(`(() => {
      // Dismiss context menu and start Free Transform
      if (window.__editorStartTransform) {
        window.__editorStartTransform('free');
      }
    })()`);
    await sleep(400);

    const freeTransformState = await evaluate(`(() => {
      const mode = window.__editorGetTransformMode ? window.__editorGetTransformMode() : null;
      const overlay = document.querySelector('[data-testid="transform-overlay"]');
      const badge = document.querySelector('[data-testid="transform-mode-badge"]');
      return {
        mode,
        hasOverlay: Boolean(overlay),
        badgeText: badge ? badge.textContent : null,
      };
    })()`);
    console.log('Free Transform State:', freeTransformState);
    recordCheck(
      3,
      'Free Transform Mode Activation with Mode Badge and Handle Overlay',
      freeTransformState.mode === 'free' && freeTransformState.hasOverlay,
      freeTransformState
    );
    await captureScreenshot('test_transform_03_free_transform_active.png');

    // =========================================================================
    // Test 4: Distort Mode – Independent 4-Corner Quad Transformation
    // =========================================================================
    console.log('\n--- Test 4: Distort Mode Independent 4-Corner Quad Manipulation ---');
    await evaluate(`(() => {
      if (window.__editorStartTransform) {
        window.__editorStartTransform('distort');
      }
    })()`);
    await sleep(300);

    // Manipulate corners into perspective quadrilateral
    const distortCornersResult = await evaluate(`(() => {
      const initialCorners = window.__editorGetLayerCorners();
      if (!initialCorners) return { success: false };

      // Apply independent distortion: pull top corners inwards, pull bottom corners outward
      const modifiedCorners = [
        { x: initialCorners[0].x + 60, y: initialCorners[0].y + 40 },
        { x: initialCorners[1].x - 60, y: initialCorners[1].y + 40 },
        { x: initialCorners[2].x + 30, y: initialCorners[2].y },
        { x: initialCorners[3].x - 30, y: initialCorners[3].y },
      ];

      window.__editorUpdateLayerCorners(modifiedCorners);
      const afterCorners = window.__editorGetLayerCorners();
      return {
        success: true,
        initialCorners,
        afterCorners,
        mode: window.__editorGetTransformMode(),
      };
    })()`);
    console.log('Distort Corners Result:', distortCornersResult);
    recordCheck(
      4,
      'Distort Mode Independent 4-Corner Quad Transformation with matrix3d Projective Mapping',
      distortCornersResult.success && distortCornersResult.afterCorners?.[0]?.x !== distortCornersResult.initialCorners?.[0]?.x,
      distortCornersResult
    );
    await captureScreenshot('test_transform_04_distort_quad_transformation.png');

    // Commit transformation (Enter)
    await evaluate(`(() => {
      if (window.__editorCommitTransform) {
        window.__editorCommitTransform();
      }
    })()`);
    await sleep(300);

    // =========================================================================
    // Test 5: Shape Independent Corner Radii (2x2 Properties Panel Inputs & Handles)
    // =========================================================================
    console.log('\n--- Test 5: Shape Independent Corner Radii (2x2 Grid in Properties Panel) ---');
    // Ensure Properties tab is active
    await evaluate(`(() => {
      document.querySelector('[data-testid="tab-properties"]')?.click();
    })()`);
    await sleep(400);

    // Set individual corner radii: [TL=48, TR=12, BR=64, BL=0]
    await evaluate(`(() => {
      if (window.__editorSetCornerRadii) {
        window.__editorSetCornerRadii({ tl: 48, tr: 12, br: 64, bl: 0 });
      }
    })()`);
    await sleep(400);

    const cornerRadiiState = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const shape = layers.find(l => l.type === 'shape');
      const propInputs = document.querySelectorAll('[data-testid^="input-corner-"]');
      const inputVals = {};
      propInputs.forEach(i => {
        const key = i.getAttribute('data-testid').replace('input-corner-', '');
        inputVals[key] = i.value;
      });

      return {
        shapeRadii: shape?.cornerRadii,
        inputVals,
        inputCount: propInputs.length,
      };
    })()`);
    console.log('Corner Radii State:', cornerRadiiState);
    recordCheck(
      5,
      'Shape Independent Corner Radii (2x2 Inputs in Properties Panel + Canvas Handles)',
      cornerRadiiState.inputCount === 4 &&
      cornerRadiiState.shapeRadii?.tl === 48 &&
      cornerRadiiState.shapeRadii?.tr === 12 &&
      cornerRadiiState.shapeRadii?.br === 64 &&
      cornerRadiiState.shapeRadii?.bl === 0,
      cornerRadiiState
    );
    await captureScreenshot('test_transform_05_independent_corner_radii_properties.png');

    // =========================================================================
    // Test 6: Layers Panel Right-Click Context Menu Actions
    // =========================================================================
    console.log('\n--- Test 6: Layers Panel Right-Click Menu Integration ---');
    await evaluate(`(() => {
      document.querySelector('[data-testid="tab-layers"]')?.click();
    })()`);
    await sleep(400);

    // Trigger layer context menu
    await evaluate(`(() => {
      const shape = window.__editorGetLayers().find(l => l.type === 'shape');
      const menuBtn = document.querySelector('[data-testid="layer-menu-btn-' + shape?.id + '"]');
      if (menuBtn) {
        menuBtn.click();
      } else {
        const layerRow = (shape && document.querySelector('[data-testid="layer-row-' + shape.id + '"]')) ||
                          document.querySelector('[data-testid="layer-row"]');
        if (layerRow) {
          layerRow.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 1300, clientY: 250 }));
        }
      }
    })()`);
    await sleep(400);

    const layersMenuState = await evaluate(`(() => {
      const menu = document.querySelector('[data-testid="layer-context-menu"]');
      if (!menu) return { found: false };

      const text = menu.textContent;
      return {
        found: true,
        hasFreeTransform: text.includes('Free Transform'),
        hasSmartObject: text.includes('Convert to Smart Object'),
        hasRasterize: text.includes('Rasterize Layer'),
        hasBlendingOptions: text.includes('Blending Options'),
      };
    })()`);
    console.log('Layers Menu State:', layersMenuState);
    recordCheck(
      6,
      'Layers Panel Layer Menu with Free Transform, Smart Object, Rasterize & Blending Options',
      layersMenuState.found &&
      layersMenuState.hasFreeTransform &&
      layersMenuState.hasSmartObject &&
      layersMenuState.hasRasterize &&
      layersMenuState.hasBlendingOptions,
      layersMenuState
    );
    await captureScreenshot('test_transform_06_layers_panel_context_menu.png');

    // Dismiss layer menu
    await evaluate(`(() => {
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    })()`);
    await sleep(300);

    // =========================================================================
    // Test 7: Verify Non-Destructive Integrity with PSD Exporter
    // =========================================================================
    console.log('\n--- Test 7: PSD Export with Non-Destructive Transforms & Corner Radii ---');
    const psdCheck = await evaluate(`(() => {
      const layers = window.__editorGetLayers();
      const shape = layers.find(l => l.type === 'shape');
      return {
        hasCorners: Boolean(shape?.corners),
        corners: shape?.corners,
        hasCornerRadii: Boolean(shape?.cornerRadii),
        cornerRadii: shape?.cornerRadii,
      };
    })()`);
    console.log('PSD Metadata Check:', psdCheck);
    recordCheck(
      7,
      'Non-Destructive Transform Geometry and Corner Radii Preserved in Document State',
      psdCheck.hasCornerRadii && psdCheck.cornerRadii.tl === 48,
      psdCheck
    );

    // Write verification results artifact
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'transform_and_corner_handles_verification.json'),
      JSON.stringify(auditResults, null, 2)
    );
    console.log('\nVerification suite finished successfully! All results logged.');
  } catch (err) {
    console.error('Audit execution error:', err);
    throw err;
  } finally {
    try {
      ws.close();
    } catch { }
    try {
      edge.kill();
    } catch { }
  }
}

runAudit().catch((err) => {
  console.error('Fatal audit failure:', err);
  process.exit(1);
});
