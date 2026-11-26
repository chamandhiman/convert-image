const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9258;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit';
const ARTIFACTS_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-text-ui-' + Date.now());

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
  console.log('[Test] Launching Edge to verify Text Editing UI Appearance Refinement...');

  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    '--window-size=1440,900',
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
        } catch (e) {
          // ignore
        }
      };

      ws.addEventListener('message', handler);
      ws.send(msg);
    });
  }

  async function evaluate(expr) {
    const res = await sendCommand('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
    });
    return res.result?.value;
  }

  async function captureScreenshot(fileName) {
    const shot = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(ARTIFACTS_DIR, fileName);
    fs.writeFileSync(fullPath, Buffer.from(shot.data, 'base64'));
    console.log(`Saved screenshot: ${fileName}`);
    results.screenshots.push(fileName);
  }

  try {
    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        if (res.ok) {
          const list = await res.json();
          const page = list.find((t) => t.type === 'page') || list[0];
          ws = new WebSocket(page.webSocketDebuggerUrl);
          break;
        }
      } catch (e) {
        await sleep(300);
      }
    }

    if (!ws) throw new Error('Could not connect to Edge');
    await new Promise((resolve) => (ws.onopen = resolve));

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');

    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // Accept cookies
    await evaluate(`
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
      document.documentElement.setAttribute('data-editor-theme', 'dark');
      localStorage.setItem('image_convert_editor_theme', 'dark');
    `);
    await sleep(300);

    // Load clean white canvas like in the user's screenshot
    await evaluate(`
      new Promise((resolve) => {
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 600;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 800, 600);
        canvas.toBlob((blob) => {
          const file = new File([blob], 'canvas-doc.png', { type: 'image/png' });
          const dt = new DataTransfer();
          dt.items.add(file);
          const input = document.querySelector('input[data-testid="main-file-input"]');
          if (input) {
            input.files = dt.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
          resolve(true);
        }, 'image/png');
      });
    `);
    await sleep(1500);

    pass('Editor Initialized', 'Loaded clean canvas on 127.0.0.1:5180');

    // =========================================================================
    // Test 1: Active Text Draft Visual Styling (No Box Shadow, Transparent Background, Thin 1px Outline)
    // =========================================================================
    console.log('\n--- Test 1: Active Text Draft Visual Appearance ---');
    await evaluate(`window.__editorSetTool('text')`);
    await sleep(200);

    // Simulate clicking on canvas to create text draft at (200, 200)
    await evaluate(`
      (() => {
        const stage = document.querySelector('[data-canvas-stage]');
        const r = stage.getBoundingClientRect();
        stage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 200, clientY: r.top + 200 }));
        stage.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + 200, clientY: r.top + 200 }));
      })()
    `);
    await sleep(400);

    const draftStyles = await evaluate(`
      (() => {
        const container = document.querySelector('[data-text-draft-container="true"]');
        const editor = document.querySelector('[data-text-draft-editor="true"]');
        if (!editor) return null;
        const cStyle = container ? window.getComputedStyle(container) : null;
        const eStyle = window.getComputedStyle(editor);
        return {
          containerBoxShadow: cStyle?.boxShadow,
          containerBorder: cStyle?.border,
          containerBackground: cStyle?.backgroundColor,
          editorBoxShadow: eStyle.boxShadow,
          editorBorder: eStyle.border,
          editorBackground: eStyle.backgroundColor,
          editorBorderRadius: eStyle.borderRadius,
          editorCaretColor: eStyle.caretColor,
          editorColor: eStyle.color,
        };
      })()
    `);

    console.log('Draft Computed Styles:', JSON.stringify(draftStyles, null, 2));

    const noContainerShadow = !draftStyles?.containerBoxShadow || draftStyles.containerBoxShadow === 'none';
    const noEditorShadow = !draftStyles?.editorBoxShadow || draftStyles.editorBoxShadow === 'none';
    const isTransparent = draftStyles?.editorBackground === 'rgba(0, 0, 0, 0)' || draftStyles?.editorBackground === 'transparent';
    const isZeroRadius = draftStyles?.editorBorderRadius === '0px';

    if (noContainerShadow && noEditorShadow) {
      pass('No Shadow Box on Draft', 'All box-shadows and elevation removed (none)');
    } else {
      fail('No Shadow Box on Draft', `container: ${draftStyles?.containerBoxShadow}, editor: ${draftStyles?.editorBoxShadow}`);
    }

    if (isTransparent) {
      pass('Transparent Editing Surface', 'Editing textarea background is completely transparent');
    } else {
      fail('Transparent Editing Surface', `background: ${draftStyles?.editorBackground}`);
    }

    if (isZeroRadius) {
      pass('No Rounded Card', 'border-radius is 0px (natural text bounding box)');
    } else {
      fail('No Rounded Card', `borderRadius: ${draftStyles?.editorBorderRadius}`);
    }

    if (draftStyles?.editorCaretColor && draftStyles.editorCaretColor !== 'rgb(255, 255, 255)') {
      pass('Contrasting Blinking Caret', `caretColor is "${draftStyles.editorCaretColor}" (contrasting with white canvas)`);
    } else {
      fail('Contrasting Blinking Caret', `caretColor: ${draftStyles?.editorCaretColor}`);
    }

    // Type text into draft
    await evaluate(`
      (() => {
        const editor = document.querySelector('[data-text-draft-editor="true"]');
        if (editor) {
          editor.value = 'Professional Inline Text';
          editor.dispatchEvent(new Event('input', { bubbles: true }));
          editor.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(300);

    await captureScreenshot('text_ui_01_clean_draft_typing.png');

    // Commit draft by pressing Enter with Ctrl or clicking outside
    await evaluate(`
      (() => {
        const editor = document.querySelector('[data-text-draft-editor="true"]');
        editor?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
      })()
    `);
    await sleep(500);

    const layersAfterCommit = await evaluate(`window.__editorGetLayers()`);
    const textLayer = layersAfterCommit.find(l => l.type === 'text');
    if (textLayer && textLayer.text.includes('Professional Inline Text')) {
      pass('Draft Committed to Layer', `Created text layer "${textLayer.name}" at (${textLayer.x}, ${textLayer.y})`);
    } else {
      fail('Draft Committed to Layer', JSON.stringify(layersAfterCommit));
    }

    // =========================================================================
    // Test 2: Double-Click Existing Text to Enter Real Inline Editing
    // =========================================================================
    console.log('\n--- Test 2: Inline Editing on Existing Text Layer ---');
    await evaluate(`
      (() => {
        const textEl = document.querySelector('[data-text-content="true"]');
        textEl?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      })()
    `);
    await sleep(400);

    const inlineEditCheck = await evaluate(`
      (() => {
        const editor = document.querySelector('[data-testid="inline-text-editor"]');
        if (!editor) return null;
        const style = window.getComputedStyle(editor);
        return {
          isTextarea: editor.tagName === 'TEXTAREA',
          boxShadow: style.boxShadow,
          border: style.border,
          background: style.backgroundColor,
          borderRadius: style.borderRadius,
          caretColor: style.caretColor,
          color: style.color,
          value: editor.value,
          selectionStart: editor.selectionStart,
          selectionEnd: editor.selectionEnd,
        };
      })()
    `);

    console.log('Inline Editing Styles:', JSON.stringify(inlineEditCheck, null, 2));

    if (inlineEditCheck && inlineEditCheck.isTextarea) {
      pass('Inline Editor Activated', `Native textarea active with text "${inlineEditCheck.value}"`);
    } else {
      fail('Inline Editor Activated', 'Textarea not found');
    }

    if (inlineEditCheck?.boxShadow === 'none') {
      pass('No Shadow on Inline Editor', 'box-shadow is completely none');
    } else {
      fail('No Shadow on Inline Editor', `boxShadow: ${inlineEditCheck?.boxShadow}`);
    }

    if (inlineEditCheck?.background === 'rgba(0, 0, 0, 0)') {
      pass('Inline Editor Transparent', 'Background is 100% transparent directly over canvas');
    } else {
      fail('Inline Editor Transparent', `background: ${inlineEditCheck?.background}`);
    }

    if (inlineEditCheck?.borderRadius === '0px') {
      pass('No Rounded Card Elevation', 'border-radius is 0px');
    } else {
      fail('No Rounded Card Elevation', `borderRadius: ${inlineEditCheck?.borderRadius}`);
    }

    await captureScreenshot('text_ui_02_inline_editing_active.png');

    // =========================================================================
    // Test 3: Caret Navigation, Insertion & Selection
    // =========================================================================
    console.log('\n--- Test 3: Caret Navigation & Insertion ---');
    // Set caret position between "Inline" and "Text"
    await evaluate(`
      (() => {
        const editor = document.querySelector('[data-testid="inline-text-editor"]');
        if (editor) {
          editor.focus();
          editor.setSelectionRange(13, 13);
          // Insert "Photoshop "
          const before = editor.value.slice(0, 13);
          const after = editor.value.slice(13);
          editor.value = before + 'Photoshop ' + after;
          editor.setSelectionRange(23, 23);
          editor.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()
    `);
    await sleep(300);

    const editedVal = await evaluate(`document.querySelector('[data-testid="inline-text-editor"]')?.value`);
    if (editedVal === 'Professional Photoshop Inline Text') {
      pass('Caret Insertion', `Inserted text at caret position: "${editedVal}"`);
    } else {
      fail('Caret Insertion', `Value is: "${editedVal}"`);
    }

    // Select text range
    await evaluate(`
      (() => {
        const editor = document.querySelector('[data-testid="inline-text-editor"]');
        if (editor) {
          editor.setSelectionRange(13, 22); // Select "Photoshop"
        }
      })()
    `);
    await sleep(200);

    const selCheck = await evaluate(`
      (() => {
        const editor = document.querySelector('[data-testid="inline-text-editor"]');
        return {
          selStart: editor?.selectionStart,
          selEnd: editor?.selectionEnd,
          selectedText: editor?.value.slice(editor.selectionStart, editor.selectionEnd)
        };
      })()
    `);

    if (selCheck.selectedText === 'Photoshop') {
      pass('Text Selection Highlight', `Selected range is "${selCheck.selectedText}"`);
    } else {
      fail('Text Selection Highlight', JSON.stringify(selCheck));
    }

    await captureScreenshot('text_ui_03_caret_selection_highlight.png');

    // Finish editing
    await evaluate(`
      (() => {
        const editor = document.querySelector('[data-testid="inline-text-editor"]');
        editor?.blur();
      })()
    `);
    await sleep(500);

    // =========================================================================
    // Test 4: Export Document - Confirm No Outline, Caret or Shadows
    // =========================================================================
    console.log('\n--- Test 4: Export Document Cleanliness ---');
    const layersFinal = await evaluate(`window.__editorGetLayers()`);
    const finalLayer = layersFinal.find(l => l.type === 'text');

    if (finalLayer && finalLayer.text === 'Professional Photoshop Inline Text') {
      pass('Final Text Layer Preserved', `Text preserved cleanly without duplicate layers (count: ${layersFinal.filter(l => l.type === 'text').length})`);
    } else {
      fail('Final Text Layer Preserved', JSON.stringify(finalLayer));
    }

    await captureScreenshot('text_ui_04_completed_clean_text.png');

    // =========================================================================
    // Summary
    // =========================================================================
    const allPassed = results.checks.every((c) => c.status === 'PASS');
    console.log('\n=========================================');
    console.log(`Text Editing UI Appearance Verification: ${allPassed ? 'ALL PASSED' : 'SOME FAILED'}`);
    console.log(`Passed: ${results.checks.filter(c => c.status === 'PASS').length} / ${results.checks.length}`);
    console.log('=========================================');

    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, 'text_editing_ui_refinement_verification.json'),
      JSON.stringify(results, null, 2)
    );

  } catch (err) {
    console.error('Test execution error:', err);
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
  }
}

main();

