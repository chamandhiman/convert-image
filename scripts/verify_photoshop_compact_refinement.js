import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

const outDir = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity\\brain\\d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'edge-compact-' + Date.now());

const edge = spawn(edgePath, [
  '--headless=new',
  '--remote-debugging-port=9247',
  `--user-data-dir=${userDataDir}`,
  '--window-size=1440,900',
  '--disable-gpu',
  '--no-first-run',
  'about:blank',
]);

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPort() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9247/json/list');
      if (res.ok) return await res.json();
    } catch {
      await sleep(300);
    }
  }
  throw new Error('Timeout waiting for port');
}

async function run() {
  try {
    const targets = await waitForPort();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

    let idCounter = 1;
    const pending = new Map();

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    };

    await new Promise((resolve) => (ws.onopen = resolve));

    function send(method, params = {}) {
      return new Promise((resolve) => {
        const id = idCounter++;
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evalCode(expression) {
      const res = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      return res.result?.result?.value;
    }

    async function captureScreenshot(fileName) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(outDir, fileName), Buffer.from(shot.result.data, 'base64'));
      console.log(`Saved screenshot: ${fileName}`);
    }

    await send('Page.enable');
    await send('DOM.enable');

    console.log('Navigating to editor...');
    await send('Page.navigate', { url: 'http://127.0.0.1:5180/edit' });
    await sleep(2000);

    // Dismiss cookie banner
    await evalCode(`
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    `);
    await sleep(400);

    // Set dark theme
    await evalCode(`
      document.documentElement.setAttribute('data-editor-theme', 'dark');
      localStorage.setItem('image_convert_editor_theme', 'dark');
    `);
    await sleep(300);

    // Load test artwork
    console.log('Loading test artwork to open workspace...');
    await evalCode(`
      new Promise((resolve) => {
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 600;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 800, 600);
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 36px Poppins, sans-serif';
        ctx.fillText('Photoshop Compact Workspace', 120, 250);
        ctx.font = '24px Poppins, sans-serif';
        ctx.fillText('Precision Rulers, Panels & Dropdowns', 120, 320);

        canvas.toBlob((blob) => {
          const file = new File([blob], 'photoshop-doc.png', { type: 'image/png' });
          const dt = new DataTransfer();
          dt.items.add(file);
          const input = document.querySelector('input[data-testid="main-file-input"]');
          if (input) {
            input.files = dt.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
          resolve(true);
        }, 'image/png');
      })
    `);
    await sleep(1500);

    // Capture clean dark workspace
    await captureScreenshot('photoshop_compact_01_workspace_dark.png');

    // Switch to Text tool
    console.log('Activating Text tool...');
    await evalCode(`
      const textBtn = document.querySelector('[data-tool-id="text"]');
      if (textBtn) textBtn.click();
    `);
    await sleep(800);

    // Capture Text options bar
    await captureScreenshot('photoshop_compact_04_text_tool_options_bar.png');

    // Click font family dropdown button
    console.log('Opening font dropdown...');
    await evalCode(`
      const fontBtn = document.querySelector('[data-testid="font-select-trigger"]');
      if (fontBtn) fontBtn.click();
    `);
    await sleep(600);

    // Filter by typing 'popp'
    await evalCode(`
      const searchInput = document.querySelector('[class*="searchInput"]');
      if (searchInput) {
        searchInput.value = 'popp';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    `);
    await sleep(600);

    // Capture dark font dropdown
    await captureScreenshot('photoshop_compact_02_font_dropdown_dark.png');

    // Measure metrics
    const metrics = await evalCode(`
      (() => {
        const toolbar = document.querySelector('aside') || document.querySelector('[class*="toolbarWrapper"]') || document.querySelector('[class*="LeftToolPanel"]');
        const topRuler = document.querySelector('[data-testid="top-ruler"]') || document.querySelector('[class*="topRulerWrap"]');
        const leftRuler = document.querySelector('[data-testid="left-ruler"]') || document.querySelector('[class*="leftRulerWrap"]');
        const menubar = document.querySelector('header') || document.querySelector('[class*="menuBarWrapper"]');
        const contextual = document.querySelector('[class*="contextualToolbarWrapper"]');
        const sidebar = document.querySelector('[class*="rightSidebar"]') || document.querySelector('[class*="RightWorkspace"]');
        const layerRows = document.querySelectorAll('[class*="layerRow"]');
        const fontDropdown = document.querySelector('[class*="dropdownFlyout"]');
        
        return {
          toolbarWidth: toolbar ? Math.round(toolbar.getBoundingClientRect().width) : null,
          topRulerHeight: topRuler ? Math.round(topRuler.getBoundingClientRect().height) : null,
          leftRulerWidth: leftRuler ? Math.round(leftRuler.getBoundingClientRect().width) : null,
          menubarHeight: menubar ? Math.round(menubar.getBoundingClientRect().height) : null,
          contextualHeight: contextual ? Math.round(contextual.getBoundingClientRect().height) : null,
          sidebarWidth: sidebar ? Math.round(sidebar.getBoundingClientRect().width) : null,
          layerRowCount: layerRows.length,
          layerRowHeight: layerRows.length > 0 ? Math.round(layerRows[0].getBoundingClientRect().height) : null,
          fontDropdownVisible: Boolean(fontDropdown)
        };
      })()
    `);
    console.log('Final Layout Metrics:', JSON.stringify(metrics, null, 2));

    fs.writeFileSync(
      path.join(outDir, 'photoshop_compact_metrics.json'),
      JSON.stringify(metrics, null, 2)
    );

    ws.close();
    edge.kill();
    console.log('Verification finished successfully!');
  } catch (err) {
    console.error('Error running test:', err);
    edge.kill();
  }
}

run();
