const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9655;
const PREVIEW_URL = 'http://localhost:5173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-verify-text-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);
  edgeProcess.stderr.on('data', (d) => console.error('[Edge stderr]', d.toString()));

  let ws = null;
  let msgId = 1;

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const message = JSON.stringify({ id, method, params });
      const timer = setTimeout(() => {
        ws.removeEventListener('message', handler);
        reject(new Error(`Timeout waiting for CDP method: ${method}`));
      }, 25000);

      const handler = (evt) => {
        try {
          const raw = typeof evt.data === 'string' ? evt.data : evt.data.toString();
          const res = JSON.parse(raw);
          if (res.id === id) {
            clearTimeout(timer);
            ws.removeEventListener('message', handler);
            if (res.error) reject(res.error);
            else resolve(res.result);
          }
        } catch (e) { }
      };
      ws.addEventListener('message', handler);
      ws.send(message);
    });
  }

  async function evalExpr(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }

  async function takeScreenshot(name) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const filePath = path.join(SCREENSHOT_DIR, name);
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
    console.log(`[Screenshot] Saved: ${name}`);
    return filePath;
  }

  async function clickAt(x, y, clickCount = 1) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount });
    if (clickCount === 2) {
      // Also dispatch second click explicitly if needed for dblclick
    }
  }

  async function dblClickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(40);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 2 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 2 });
  }

  async function typeText(text) {
    for (const ch of text) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch });
      await send('Input.dispatchKeyEvent', { type: 'char', text: ch });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', text: ch });
    }
  }

  async function pressKey(key, code, windowsVirtualKeyCode, modifiers = 0) {
    await send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code,
      windowsVirtualKeyCode,
      modifiers,
    });
    await send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode,
      modifiers,
    });
  }

  const results = {};

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      await sleep(400);
      try {
        const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        if (response.ok) {
          const targets = await response.json();
          const page = targets.find((t) => t.type === 'page') || targets[0];
          if (page && page.webSocketDebuggerUrl) {
            wsUrl = page.webSocketDebuggerUrl;
            break;
          }
        }
      } catch (e) { }
    }

    if (!wsUrl) {
      throw new Error('Failed to connect to Edge CDP on port ' + PORT);
    }

    const WSClient = typeof WebSocket !== 'undefined' ? WebSocket : globalThis.WebSocket;
    ws = new WSClient(wsUrl);
    await new Promise((resolve) => { ws.onopen = resolve; });

    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await send('Runtime.enable');
    await send('DOM.enable');
    ws.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
        if (msg.method === 'Runtime.exceptionThrown') {
          console.error('[Page Exception]', JSON.stringify(msg.params?.exceptionDetails));
        }
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          console.error('[Page Console Error]', msg.params?.args?.map(a => a.value || a.description).join(' '));
        }
      } catch (e) { }
    });
    await send('Page.navigate', { url: PREVIEW_URL });

    // Wait for editor ready
    let ready = false;
    for (let i = 0; i < 60; i++) {
      ready = await evalExpr(`Boolean(document.querySelector('[data-canvas-stage]') && window.__editorSetTool)`);
      if (ready) break;
      const hasWelcome = await evalExpr(`Boolean(document.querySelector('[data-testid="preset-card-ig-post"], [data-testid="welcome-card-new-project"]'))`);
      if (i % 5 === 0) {
        const bodyLen = await evalExpr(`document.body?.innerText?.length || 0`);
        console.log(`[Wait ${i}] ready=${ready}, hasWelcome=${hasWelcome}, bodyLen=${bodyLen}`);
      }
      if (hasWelcome) {
        await evalExpr(`
          const card = document.querySelector('[data-testid="preset-card-ig-post"]') || document.querySelector('[data-testid="welcome-card-new-project"]');
          card?.click();
          setTimeout(() => {
            document.querySelector('[data-testid="new-project-submit-btn"]')?.click();
          }, 300);
        `);
      }
      await sleep(500);
    }
    if (!ready) {
      await takeScreenshot('text_fix_debug_not_ready.png');
      throw new Error('Editor did not become ready');
    }
    await sleep(600);

    // Get stage bounds
    const stageBox = await evalExpr(`
      (function() {
        const s = document.querySelector('[data-canvas-stage]');
        const r = s.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      })()
    `);
    console.log('Stage box:', stageBox);

    // Activate Text Tool
    await evalExpr(`window.__editorSetTool('text')`);
    await sleep(300);

    // --- TEST 1: Create Text Layer 1 ---
    const t1X = stageBox.left + 120;
    const t1Y = stageBox.top + 100;
    await clickAt(t1X, t1Y);
    await sleep(300);

    const draft1Open = await evalExpr(`Boolean(document.querySelector('[data-testid="inline-text-editor"]'))`);
    results.draft1Opened = draft1Open;

    await typeText('First Text');
    await sleep(200);

    // Commit Text Layer 1 via Ctrl+Enter
    await pressKey('Enter', 'Enter', 13, 2); // modifiers 2 = Ctrl
    await sleep(400);

    const layer1AfterCreate = await evalExpr(`
      (function() {
        const layers = window.__editorGetLayers();
        const t = layers.find(l => l.type === 'text' && l.text === 'First Text');
        return t ? { id: t.id, text: t.text, color: t.color, fontFamily: t.fontFamily } : null;
      })()
    `);
    console.log('Layer 1 created:', layer1AfterCreate);
    results.layer1DefaultBlack = layer1AfterCreate?.color?.toLowerCase() === '#000000';

    // --- TEST 2: Change Layer 1 color to RED (#ff0000) and font to Roboto ---
    await evalExpr(`
      (function() {
        const l1 = window.__editorGetLayers().find(l => l.type === 'text' && l.text === 'First Text');
        if (l1) {
          window.__editorUpdateLayer(l1.id, { color: '#ff0000', fontFamily: 'Roboto' }, true);
        }
      })()
    `);
    await sleep(300);

    // Also test changing color via ContextualToolbar input directly to verify handleTextUpdate doesn't leak
    await evalExpr(`
      (function() {
        const colorInput = document.querySelector('[data-testid="contextual-toolbar"] input[type="color"]');
        if (colorInput) {
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeSetter.call(colorInput, '#ff0000');
          colorInput.dispatchEvent(new Event('input', { bubbles: true }));
          colorInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(300);

    // --- TEST 3: Create Text Layer 2 -> MUST BE BLACK (#000000), NOT RED! ---
    const t2X = stageBox.left + 120;
    const t2Y = stageBox.top + 220;
    await clickAt(t2X, t2Y);
    await sleep(300);
    await typeText('Second Text');
    await sleep(200);
    await pressKey('Enter', 'Enter', 13, 2);
    await sleep(400);

    const layer2AfterCreate = await evalExpr(`
      (function() {
        const layers = window.__editorGetLayers();
        const t = layers.find(l => l.type === 'text' && l.text === 'Second Text');
        return t ? { id: t.id, text: t.text, color: t.color, fontFamily: t.fontFamily } : null;
      })()
    `);
    console.log('Layer 2 created:', layer2AfterCreate);
    results.layer2StartsBlack = layer2AfterCreate?.color?.toLowerCase() === '#000000';
    results.layer2DefaultFont = layer2AfterCreate?.fontFamily === 'Poppins';

    // Change Layer 2 color to BLUE (#0000ff) and font to Montserrat
    await evalExpr(`
      (function() {
        const l2 = window.__editorGetLayers().find(l => l.type === 'text' && l.text === 'Second Text');
        if (l2) {
          window.__editorUpdateLayer(l2.id, { color: '#0000ff', fontFamily: 'Montserrat', fontWeight: 'bold', fontStyle: 'italic' }, true);
        }
      })()
    `);
    await sleep(300);

    // --- TEST 4: Set Foreground swatch to purple (#7c3aed) & Background to green (#10b981), then create Text Layer 3 ---
    await evalExpr(`
      window.__editorSetForegroundColor && window.__editorSetForegroundColor('#7c3aed');
      window.__editorSetBackgroundColor && window.__editorSetBackgroundColor('#10b981');
    `);
    await sleep(200);

    const t3X = stageBox.left + 120;
    const t3Y = stageBox.top + 340;
    await clickAt(t3X, t3Y);
    await sleep(300);
    await typeText('Third Text');
    await sleep(200);
    await pressKey('Enter', 'Enter', 13, 2);
    await sleep(400);

    const allTextLayers = await evalExpr(`
      window.__editorGetLayers().filter(l => l.type === 'text').map(l => ({ id: l.id, text: l.text, color: l.color, fontFamily: l.fontFamily }))
    `);
    console.log('All 3 text layers:', allTextLayers);
    results.threeLayersIndependent =
      allTextLayers.length === 3 &&
      allTextLayers[0].color.toLowerCase() === '#ff0000' &&
      allTextLayers[0].fontFamily === 'Roboto' &&
      allTextLayers[1].color.toLowerCase() === '#0000ff' &&
      allTextLayers[1].fontFamily === 'Montserrat' &&
      allTextLayers[2].color.toLowerCase() === '#000000' &&
      allTextLayers[2].fontFamily === 'Poppins';

    await takeScreenshot('text_fix_01_three_layers_independent.png');

    // --- TEST 5: Verify ContextualToolbar reflects selected layer's saved color ---
    await evalExpr(`window.__editorSelectLayer('${allTextLayers[0].id}')`);
    await sleep(250);
    const toolbarColorL1 = await evalExpr(`document.querySelector('[data-testid="contextual-toolbar"] input[type="color"]')?.value`);
    await evalExpr(`window.__editorSelectLayer('${allTextLayers[2].id}')`);
    await sleep(250);
    const toolbarColorL3 = await evalExpr(`document.querySelector('[data-testid="contextual-toolbar"] input[type="color"]')?.value`);
    results.toolbarReflectsSelectedLayer = toolbarColorL1?.toLowerCase() === '#ff0000' && toolbarColorL3?.toLowerCase() === '#000000';

    // --- TEST 6: Re-edit Layer 1 via single-click select + double-click edit on canvas ---
    const l1Rect = await evalExpr(`
      (function() {
        const el = document.querySelector('[data-layer-id="${allTextLayers[0].id}"]');
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()
    `);
    // Single-click first
    await clickAt(l1Rect.x, l1Rect.y);
    await sleep(200);
    const countAfterSingleClick = await evalExpr(`window.__editorGetLayers().filter(l => l.type === 'text').length`);
    const editorOpenOnSingleClick = await evalExpr(`Boolean(document.querySelector('[data-testid="inline-text-editor"]'))`);
    results.singleClickSelectsWithoutDuplicateOrEdit = countAfterSingleClick === 3 && !editorOpenOnSingleClick;

    // Double-click to enter edit mode
    await dblClickAt(l1Rect.x, l1Rect.y);
    await sleep(300);
    const editorInfo = await evalExpr(`
      (function() {
        const ed = document.querySelector('[data-testid="inline-text-editor"]');
        return ed ? { value: ed.value, focused: document.activeElement === ed, selectionStart: ed.selectionStart } : null;
      })()
    `);
    console.log('Editor on dblclick:', editorInfo);
    results.doubleClickOpensEditorWithCaret = Boolean(editorInfo && editorInfo.value === 'First Text' && editorInfo.focused);

    await takeScreenshot('text_fix_02_reedit_layer1.png');

    // Type additional text and commit with Ctrl+Enter
    await typeText(' Edited');
    await sleep(200);
    await pressKey('Enter', 'Enter', 13, 2);
    await sleep(350);

    const l1AfterEdit = await evalExpr(`window.__editorGetLayers().find(l => l.id === '${allTextLayers[0].id}')`);
    const countAfterEdit = await evalExpr(`window.__editorGetLayers().filter(l => l.type === 'text').length`);
    results.reeditPreservesColorAndNoDuplicate =
      l1AfterEdit?.text?.includes('Edited') &&
      l1AfterEdit?.color?.toLowerCase() === '#ff0000' &&
      countAfterEdit === 3;

    // --- TEST 7: Escape cancels uncommitted changes ---
    await dblClickAt(l1Rect.x, l1Rect.y);
    await sleep(250);
    await typeText(' UNCOMMITTED');
    await sleep(150);
    await pressKey('Escape', 'Escape', 27, 0);
    await sleep(250);
    const l1AfterEscape = await evalExpr(`window.__editorGetLayers().find(l => l.id === '${allTextLayers[0].id}')?.text`);
    results.escapeRestoresOriginal = l1AfterEscape === l1AfterEdit.text;

    // --- TEST 8: Select Layer 2 in Layers Panel, then double-click on canvas (with Move tool) ---
    await evalExpr(`window.__editorSetTool('move')`);
    await sleep(200);
    await evalExpr(`document.querySelector('[data-testid="layer-row-${allTextLayers[1].id}"]')?.click()`);
    await sleep(250);
    const l2Rect = await evalExpr(`
      (function() {
        const el = document.querySelector('[data-layer-id="${allTextLayers[1].id}"]');
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()
    `);
    await dblClickAt(l2Rect.x, l2Rect.y);
    await sleep(300);
    const editorL2 = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    results.layersPanelSelectThenDblClick = editorL2 === 'Second Text';

    await typeText(' Modified');
    await sleep(200);
    // Switch tool to finish editing
    await evalExpr(`window.__editorSetTool('move')`);
    await sleep(300);
    const l2AfterToolSwitch = await evalExpr(`window.__editorGetLayers().find(l => l.id === '${allTextLayers[1].id}')?.text`);
    results.toolSwitchCommitsEdit = l2AfterToolSwitch?.includes('Modified');

    // --- TEST 9: Undo / Redo ---
    await evalExpr(`document.querySelector('[data-testid="undo-btn"], [title*="Undo"]')?.click()`);
    await sleep(300);
    const l2AfterUndo = await evalExpr(`window.__editorGetLayers().find(l => l.id === '${allTextLayers[1].id}')?.text`);
    await evalExpr(`document.querySelector('[data-testid="redo-btn"], [title*="Redo"]')?.click()`);
    await sleep(300);
    const l2AfterRedo = await evalExpr(`window.__editorGetLayers().find(l => l.id === '${allTextLayers[1].id}')?.text`);
    results.undoRedoWorks = l2AfterUndo !== l2AfterRedo;

    await takeScreenshot('text_fix_03_final_state.png');

    console.log('\n=== VERIFICATION RESULTS ===');
    console.log(JSON.stringify(results, null, 2));
    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'text_editing_and_default_black_verification.json'),
      JSON.stringify(results, null, 2)
    );
  } catch (err) {
    console.error('[Error]', err);
    process.exitCode = 1;
  } finally {
    if (ws) ws.close();
    edgeProcess.kill('SIGKILL');
  }
}

main();