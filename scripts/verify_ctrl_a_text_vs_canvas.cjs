const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9763;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-ctrl-a-' + Date.now());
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
  edgeProcess.stderr.on('data', (d) => {
    const s = d.toString();
    if (s.includes('DevTools listening')) console.error('[Edge]', s.trim());
  });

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
        } catch (e) {}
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

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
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
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown' });
      await send('Input.dispatchKeyEvent', { type: 'char', text: ch });
      await send('Input.dispatchKeyEvent', { type: 'keyUp' });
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
      await sleep(300);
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
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Failed to connect to Edge CDP on port ' + PORT);

    const WSClient = typeof WebSocket !== 'undefined' ? WebSocket : globalThis.WebSocket;
    ws = new WSClient(wsUrl);
    await new Promise((resolve) => { ws.onopen = resolve; });

    await send('Page.enable');
    await send('Runtime.enable');
    ws.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
        if (msg.method === 'Runtime.exceptionThrown') {
          console.error('[Page Exception]', JSON.stringify(msg.params?.exceptionDetails));
        }
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          console.error('[Page Console Error]', msg.params?.args?.map(a => a.value || a.description).join(' '));
        }
      } catch (e) {}
    });
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await send('Page.navigate', { url: PREVIEW_URL });

    let ready = false;
    for (let i = 0; i < 60; i++) {
      ready = await evalExpr(`Boolean(document.querySelector('[data-canvas-stage]') && window.__editorSetTool)`);
      if (ready) break;
      const hasWelcome = await evalExpr(`Boolean(document.querySelector('[data-testid="preset-card-ig-post"], [data-testid="welcome-card-new-project"]'))`);
      if (i % 5 === 0) {
        const bodyText = await evalExpr(`document.body?.innerText || ''`);
        console.log(`[Wait ${i}] ready=${ready}, hasWelcome=${hasWelcome}, bodyLen=${bodyText.length}, text=${JSON.stringify(bodyText.slice(0, 120))}`);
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
    if (!ready) throw new Error('Editor did not become ready');
    await sleep(500);

    // Add a reference shape layer so canvas has multiple objects
    await evalExpr(`
      window.__editorAddShape('rect', {
        name: 'Ref Rect',
        x: 400,
        y: 400,
        width: 150,
        height: 150,
        fillColor: '#7c3aed',
      });
    `);
    await sleep(300);

    const stageBox = await evalExpr(`
      (function() {
        const r = document.querySelector('[data-canvas-stage]').getBoundingClientRect();
        return { left: r.left, top: r.top };
      })()
    `);

    // 1. Activate Text Tool and create a paragraph text layer
    await evalExpr(`window.__editorSetTool('text')`);
    await sleep(300);
    await clickAt(stageBox.left + 120, stageBox.top + 100);
    await sleep(300);

    const draftOpen = await evalExpr(`Boolean(document.querySelector('[data-testid="inline-text-editor"]'))`);
    console.log('Draft open:', draftOpen);

    const longParagraph = 'This is a long paragraph of text inside the Image Convert editor to verify Ctrl+A behavior.';
    await typeText(longParagraph);
    await sleep(250);
    const draftVal = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    console.log('Draft value before commit:', draftVal?.length);
    await pressKey('Enter', 'Enter', 13, 2); // Ctrl+Enter to commit
    await sleep(400);

    // 2. Double-click inside the paragraph to enter editing mode
    const textRect = await evalExpr(`
      (function() {
        const t = window.__editorGetLayers().find(l => l.type === 'text');
        const el = document.querySelector('[data-layer-id="' + t.id + '"]');
        const r = el.getBoundingClientRect();
        return { id: t.id, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()
    `);

    await dblClickAt(textRect.x, textRect.y);
    await sleep(300);

    // 3. Press Ctrl+A while editing text
    await pressKey('a', 'KeyA', 65, 2); // modifiers: 2 = Ctrl
    await sleep(200);

    const afterCtrlAEditing = await evalExpr(`
      (function() {
        const ed = document.querySelector('[data-testid="inline-text-editor"]');
        const marquee = document.querySelector('[data-selection-overlay="true"] rect, [data-selection-overlay="true"] path, [data-selection-overlay="true"] ellipse');
        return {
          hasEditor: Boolean(ed),
          focused: document.activeElement === ed,
          selStart: ed ? ed.selectionStart : -1,
          selEnd: ed ? ed.selectionEnd : -1,
          len: ed ? ed.value.length : 0,
          hasCanvasSelection: Boolean(marquee),
        };
      })()
    `);
    console.log('After Ctrl+A while editing:', afterCtrlAEditing);
    results.ctrlASelectsOnlyText =
      afterCtrlAEditing.hasEditor &&
      afterCtrlAEditing.focused &&
      afterCtrlAEditing.selStart === 0 &&
      afterCtrlAEditing.selEnd === afterCtrlAEditing.len &&
      afterCtrlAEditing.len === longParagraph.length &&
      !afterCtrlAEditing.hasCanvasSelection;

    await takeScreenshot('ctrl_a_01_text_selected_not_canvas.png');

    // 4. Type replacement text -> only that text layer changes
    await typeText('Replaced Paragraph');
    await sleep(200);
    const afterReplace = await evalExpr(`
      (function() {
        const ed = document.querySelector('[data-testid="inline-text-editor"]');
        const rectLayer = window.__editorGetLayers().find(l => l.type === 'shape');
        return {
          editorValue: ed?.value,
          rectIntact: Boolean(rectLayer && rectLayer.name === 'Ref Rect'),
        };
      })()
    `);
    results.replacementReplacesOnlyText =
      afterReplace.editorValue === 'Replaced Paragraph' && afterReplace.rectIntact;

    // 5. Test Cmd+A (metaKey = modifiers: 4) while editing text
    await pressKey('a', 'KeyA', 65, 4); // modifiers: 4 = Meta/Cmd
    await sleep(200);
    const afterCmdAEditing = await evalExpr(`
      (function() {
        const ed = document.querySelector('[data-testid="inline-text-editor"]');
        const marquee = document.querySelector('[data-selection-overlay="true"] rect, [data-selection-overlay="true"] path, [data-selection-overlay="true"] ellipse');
        return {
          selStart: ed ? ed.selectionStart : -1,
          selEnd: ed ? ed.selectionEnd : -1,
          len: ed ? ed.value.length : 0,
          hasCanvasSelection: Boolean(marquee),
        };
      })()
    `);
    results.cmdASelectsOnlyText =
      afterCmdAEditing.selStart === 0 &&
      afterCmdAEditing.selEnd === afterCmdAEditing.len &&
      !afterCmdAEditing.hasCanvasSelection;

    // 6. Test Shift+ArrowLeft and Backspace inside text editor
    await pressKey('ArrowRight', 'ArrowRight', 39, 0);
    await pressKey('ArrowLeft', 'ArrowLeft', 37, 8); // Shift+ArrowLeft (modifiers 8 = Shift)
    await pressKey('ArrowLeft', 'ArrowLeft', 37, 8);
    await sleep(150);
    const shiftSel = await evalExpr(`
      (function() {
        const ed = document.querySelector('[data-testid="inline-text-editor"]');
        return ed ? (ed.selectionEnd - ed.selectionStart) : 0;
      })()
    `);
    await pressKey('Backspace', 'Backspace', 8, 0);
    await sleep(150);
    const afterBackspace = await evalExpr(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    results.shiftArrowAndBackspaceWork = shiftSel === 2 && afterBackspace === 'Replaced Paragra';

    // 7. Exit text editing mode (Ctrl+Enter)
    await pressKey('Enter', 'Enter', 13, 2);
    await sleep(350);

    // 8. Press Ctrl+A when NOT editing text -> must select all canvas!
    await pressKey('a', 'KeyA', 65, 2);
    await sleep(300);
    const afterCtrlACanvas = await evalExpr(`
      Boolean(document.querySelector('[data-selection-overlay="true"] rect, [data-selection-overlay="true"] path, [data-selection-overlay="true"] ellipse'))
    `);
    results.ctrlAWhenNotEditingSelectsCanvas = afterCtrlACanvas;

    await takeScreenshot('ctrl_a_02_canvas_selected_when_not_editing.png');

    // Deselect (Ctrl+D), then test Cmd+A when NOT editing text
    await pressKey('d', 'KeyD', 68, 2);
    await sleep(250);
    await pressKey('a', 'KeyA', 65, 4);
    await sleep(300);
    const afterCmdACanvas = await evalExpr(`
      Boolean(document.querySelector('[data-selection-overlay="true"] rect, [data-selection-overlay="true"] path, [data-selection-overlay="true"] ellipse'))
    `);
    results.cmdAWhenNotEditingSelectsCanvas = afterCmdACanvas;

    console.log('\n=== CTRL+A VERIFICATION RESULTS ===');
    console.log(JSON.stringify(results, null, 2));
    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'ctrl_a_verification.json'),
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

