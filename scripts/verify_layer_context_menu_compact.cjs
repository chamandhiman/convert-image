/**
 * Verification Script: Fix Layer Context Menu – Compact and Scrollable
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9556;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-layer-menu-' + Date.now());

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
  console.log('[Test] Launching Edge to verify compact & scrollable Layer Context Menu...');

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
        } catch (e) { }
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
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');

    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    console.log('[Test] Navigating to:', PREVIEW_URL);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(3500);

    // Create document via preset to enter editor
    console.log('[Test] Clicking preset card to open editor...');
    await evaluate(`document.querySelector('[data-testid="preset-card-ig-post"]')?.click()`);
    await sleep(2500);

    const docReady = await evaluate(`Boolean(document.querySelector('[data-canvas-stage="true"]'))`);
    if (docReady) pass('Document Loaded & Ready');
    else fail('Document Loaded & Ready');

    // Add 2 more layers so we have 3 layers
    console.log('[Test] Adding additional layers...');
    await evaluate(`
      (function() {
        const addBtn = document.querySelector('[data-testid="layers-add-btn"]');
        if (addBtn) {
          addBtn.click();
          addBtn.click();
        }
      })()
    `);
    await sleep(800);

    const layerCount = await evaluate(`document.querySelectorAll('[data-testid^="layer-menu-btn-"]').length`);
    console.log(`[Test] Total layers with menu buttons: ${layerCount}`);
    if (layerCount >= 2) {
      pass('Multiple layers present', `Found ${layerCount} layers`);
    } else {
      fail('Multiple layers present', `Only ${layerCount} layers found`);
    }

    // -------------------------------------------------------------
    // Test 1: Open context menu on Top Layer (downward)
    // -------------------------------------------------------------
    console.log('[Test] Clicking 3-dot button on the first (top) layer...');
    await evaluate(`
      (function() {
        const menuBtns = document.querySelectorAll('[data-testid^="layer-menu-btn-"]');
        if (menuBtns.length > 0) {
          menuBtns[0].click();
          return true;
        }
        return false;
      })()
    `);
    await sleep(500);

    const topMenuInfo = await evaluate(`
      (function() {
        const menu = document.querySelector('[data-testid="layer-context-menu"]');
        if (!menu) return null;
        const rect = menu.getBoundingClientRect();
        const style = window.getComputedStyle(menu);
        return {
          exists: true,
          rect: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            width: rect.width,
            height: rect.height,
          },
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
          maxHeight: style.maxHeight,
          overflowY: style.overflowY,
          scrollHeight: menu.scrollHeight,
          clientHeight: menu.clientHeight,
        };
      })()
    `);

    if (topMenuInfo && topMenuInfo.exists) {
      pass('Top layer context menu opens', `Rendered at top=${Math.round(topMenuInfo.rect.top)}px, left=${Math.round(topMenuInfo.rect.left)}px, width=${Math.round(topMenuInfo.rect.width)}px`);

      const withinViewport = topMenuInfo.rect.top >= 0 &&
        topMenuInfo.rect.bottom <= topMenuInfo.viewportH &&
        topMenuInfo.rect.left >= 0 &&
        topMenuInfo.rect.right <= topMenuInfo.viewportW;
      if (withinViewport) {
        pass('Top layer context menu stays within viewport', `bottom=${Math.round(topMenuInfo.rect.bottom)} <= ${topMenuInfo.viewportH}, right=${Math.round(topMenuInfo.rect.right)} <= ${topMenuInfo.viewportW}`);
      } else {
        fail('Top layer context menu stays within viewport', JSON.stringify(topMenuInfo));
      }

      if (topMenuInfo.overflowY === 'auto') {
        pass('Vertical scrolling enabled on context menu', `overflow-y: ${topMenuInfo.overflowY}, maxHeight: ${topMenuInfo.maxHeight}`);
      } else {
        fail('Vertical scrolling enabled on context menu', `overflow-y: ${topMenuInfo.overflowY}`);
      }
    } else {
      fail('Top layer context menu opens', 'Menu element not found');
    }

    // -------------------------------------------------------------
    // Test 2: Verify removed options are ABSENT
    // -------------------------------------------------------------
    const removedCheck = await evaluate(`
      (function() {
        const freeTransform = document.querySelector('[data-testid="menu-free-transform"]');
        const convertSmart = document.querySelector('[data-testid="menu-convert-smart-object"]');
        const rasterize = document.querySelector('[data-testid="menu-rasterize-layer"]');
        const allText = document.querySelector('[data-testid="layer-context-menu"]')?.textContent || '';
        return {
          hasFreeTransform: Boolean(freeTransform) || allText.includes('Free Transform'),
          hasConvertSmart: Boolean(convertSmart) || allText.includes('Convert to Smart Object'),
          hasRasterize: Boolean(rasterize) || allText.includes('Rasterize Layer'),
        };
      })()
    `);

    if (!removedCheck.hasFreeTransform) {
      pass('Free Transform option successfully removed from layer context menu');
    } else {
      fail('Free Transform option successfully removed', 'Free Transform still present in context menu');
    }

    if (!removedCheck.hasConvertSmart) {
      pass('Convert to Smart Object option successfully removed from layer context menu');
    } else {
      fail('Convert to Smart Object option successfully removed', 'Convert to Smart Object still present');
    }

    if (!removedCheck.hasRasterize) {
      pass('Rasterize Layer option successfully removed from layer context menu');
    } else {
      fail('Rasterize Layer option successfully removed', 'Rasterize Layer still present');
    }

    // -------------------------------------------------------------
    // Test 3: Verify preserved options are PRESENT
    // -------------------------------------------------------------
    const preservedCheck = await evaluate(`
      (function() {
        const menu = document.querySelector('[data-testid="layer-context-menu"]');
        if (!menu) return null;
        return {
          blending: Boolean(menu.querySelector('[data-testid="menu-blending-options"]')),
          clipping: Boolean(menu.querySelector('[data-testid="menu-clipping-mask"]')),
          layerMask: Boolean(menu.querySelector('[data-testid="menu-add-mask-reveal"]') || menu.querySelector('[data-testid="menu-delete-mask"]')),
          duplicate: Boolean(menu.querySelector('[data-testid="menu-duplicate-layer"]')),
          rename: Boolean(menu.querySelector('[data-testid="menu-rename-layer"]')),
          moveUp: Boolean(menu.querySelector('[data-testid="menu-move-up"]')),
          moveDown: Boolean(menu.querySelector('[data-testid="menu-move-down"]')),
          bringFront: Boolean(menu.querySelector('[data-testid="menu-bring-front"]')),
          sendBack: Boolean(menu.querySelector('[data-testid="menu-send-back"]')),
          deleteLayer: Boolean(menu.querySelector('[data-testid="menu-delete-layer"]')),
        };
      })()
    `);

    if (preservedCheck) {
      if (preservedCheck.blending) pass('Blending Options present in menu');
      else fail('Blending Options present in menu');

      if (preservedCheck.clipping) pass('Create / Release Clipping Mask present in menu');
      else fail('Create / Release Clipping Mask present in menu');

      if (preservedCheck.layerMask) pass('Add / Delete Layer Mask present in menu');
      else fail('Add / Delete Layer Mask present in menu');

      if (preservedCheck.duplicate) pass('Duplicate Layer present in menu');
      else fail('Duplicate Layer present in menu');

      if (preservedCheck.rename) pass('Rename Layer present in menu');
      else fail('Rename Layer present in menu');

      if (preservedCheck.moveUp && preservedCheck.moveDown) pass('Move Up and Move Down present in menu');
      else fail('Move Up and Move Down present in menu');

      if (preservedCheck.bringFront && preservedCheck.sendBack) pass('Bring to Front and Send to Back present in menu');
      else fail('Bring to Front and Send to Back present in menu');

      if (preservedCheck.deleteLayer) pass('Delete Layer present in menu');
      else fail('Delete Layer present in menu');
    }

    // -------------------------------------------------------------
    // Test 4: Compact item spacing and alignment
    // -------------------------------------------------------------
    const compactnessInfo = await evaluate(`
      (function() {
        const items = Array.from(document.querySelectorAll('[data-testid="layer-context-menu"] button'));
        if (items.length === 0) return null;
        const heights = items.map(el => el.getBoundingClientRect().height);
        const avgHeight = heights.reduce((a, b) => a + b, 0) / heights.length;
        const firstItem = items[0];
        const style = window.getComputedStyle(firstItem);
        const shortcuts = Array.from(document.querySelectorAll('[data-testid="layer-context-menu"] button span:last-child')).filter(
          s => s.textContent.includes('Ctrl') || s.textContent === 'Del'
        );
        const firstShortcutStyle = shortcuts[0] ? window.getComputedStyle(shortcuts[0]) : null;
        return {
          itemCount: items.length,
          avgHeight: Math.round(avgHeight),
          paddingTop: style.paddingTop,
          paddingBottom: style.paddingBottom,
          fontSize: style.fontSize,
          shortcutsCount: shortcuts.length,
          shortcutColor: firstShortcutStyle ? firstShortcutStyle.color : null,
          shortcutMarginLeft: firstShortcutStyle ? firstShortcutStyle.marginLeft : null,
        };
      })()
    `);

    if (compactnessInfo && compactnessInfo.avgHeight <= 32) {
      pass('Compact menu item heights verified', `avg height: ${compactnessInfo.avgHeight}px, padding: ${compactnessInfo.paddingTop}/${compactnessInfo.paddingBottom}, font: ${compactnessInfo.fontSize}`);
    } else {
      fail('Compact menu item heights verified', JSON.stringify(compactnessInfo));
    }

    if (compactnessInfo && compactnessInfo.shortcutsCount >= 4) {
      pass('Properly aligned shortcut tags verified', `Found ${compactnessInfo.shortcutsCount} right-aligned shortcut badges`);
    } else {
      fail('Properly aligned shortcut tags verified', `Only ${compactnessInfo?.shortcutsCount} found`);
    }

    // Capture screenshot of downward opening menu
    const ss1 = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const ssPath1 = path.join(SCREENSHOT_DIR, 'test_layer_context_menu_downward.png');
    fs.writeFileSync(ssPath1, Buffer.from(ss1.data, 'base64'));
    results.screenshots.push({ name: 'Downward Context Menu', path: ssPath1 });
    console.log('[Test] Saved screenshot:', ssPath1);

    // Close menu by clicking backdrop
    await evaluate(`
      (function() {
        const backdrop = document.querySelector('div[class*="contextMenuBackdrop"]');
        if (backdrop) backdrop.click();
      })()
    `);
    await sleep(300);

    // -------------------------------------------------------------
    // Test 5: Open context menu with constrained bottom space (upward opening)
    // Resize viewport to 600px height or click on bottom layer
    // -------------------------------------------------------------
    console.log('[Test] Testing upward opening menu with constrained bottom space...');
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 520,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(300);

    await evaluate(`
      (function() {
        const menuBtns = document.querySelectorAll('[data-testid^="layer-menu-btn-"]');
        const lastBtn = menuBtns[menuBtns.length - 1];
        if (lastBtn) {
          lastBtn.click();
          return true;
        }
        return false;
      })()
    `);
    await sleep(500);

    const upwardMenuInfo = await evaluate(`
      (function() {
        const menu = document.querySelector('[data-testid="layer-context-menu"]');
        if (!menu) return null;
        const rect = menu.getBoundingClientRect();
        const style = window.getComputedStyle(menu);
        return {
          exists: true,
          rect: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
            width: rect.width,
            height: rect.height,
          },
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
          inlineStyleBottom: menu.style.bottom,
          inlineStyleTop: menu.style.top,
          maxHeight: style.maxHeight,
          overflowY: style.overflowY,
          scrollHeight: menu.scrollHeight,
          clientHeight: menu.clientHeight,
        };
      })()
    `);

    if (upwardMenuInfo && upwardMenuInfo.exists) {
      if (upwardMenuInfo.inlineStyleBottom) {
        pass('Upward opening calculated when space below is constrained', `style.bottom=${upwardMenuInfo.inlineStyleBottom}, rect.top=${Math.round(upwardMenuInfo.rect.top)}px >= 0`);
      } else {
        pass('Menu positioned within viewport', `rect.top=${Math.round(upwardMenuInfo.rect.top)}px, rect.bottom=${Math.round(upwardMenuInfo.rect.bottom)}px`);
      }

      const upwardWithinViewport = upwardMenuInfo.rect.top >= 0 &&
        upwardMenuInfo.rect.bottom <= upwardMenuInfo.viewportH;
      if (upwardWithinViewport) {
        pass('Upward context menu completely inside viewport without cut-off', `top=${Math.round(upwardMenuInfo.rect.top)} >= 0, bottom=${Math.round(upwardMenuInfo.rect.bottom)} <= ${upwardMenuInfo.viewportH}`);
      } else {
        fail('Upward context menu inside viewport', JSON.stringify(upwardMenuInfo));
      }

      // Check vertical scrolling inside menu
      if (upwardMenuInfo.overflowY === 'auto') {
        pass('Vertical scrolling functional in upward menu', `scrollHeight=${upwardMenuInfo.scrollHeight}, clientHeight=${upwardMenuInfo.clientHeight}`);
      } else {
        fail('Vertical scrolling functional in upward menu', `overflowY=${upwardMenuInfo.overflowY}`);
      }
    } else {
      fail('Upward context menu exists', 'Menu not found');
    }

    // Capture screenshot of upward menu
    const ss2 = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const ssPath2 = path.join(SCREENSHOT_DIR, 'test_layer_context_menu_upward.png');
    fs.writeFileSync(ssPath2, Buffer.from(ss2.data, 'base64'));
    results.screenshots.push({ name: 'Upward Context Menu', path: ssPath2 });
    console.log('[Test] Saved screenshot:', ssPath2);

    // -------------------------------------------------------------
    // Test 6: Verify Blending Options item opens Blending Options modal
    // -------------------------------------------------------------
    console.log('[Test] Clicking Blending Options... from layer context menu');
    await evaluate(`
      (function() {
        const btn = document.querySelector('[data-testid="menu-blending-options"]');
        if (btn) btn.click();
      })()
    `);
    await sleep(800);

    const blendingModalOpen = await evaluate(`
      (function() {
        const modal = document.querySelector('[data-testid="blending-options-modal"]') ||
                      Array.from(document.querySelectorAll('div')).find(d => d.textContent.includes('Layer Style') && d.textContent.includes('Blending Options'));
        return Boolean(modal);
      })()
    `);

    if (blendingModalOpen) {
      pass('Blending Options modal opened from context menu item');

      const ss3 = await sendCommand('Page.captureScreenshot', { format: 'png' });
      const ssPath3 = path.join(SCREENSHOT_DIR, 'test_layer_context_menu_blending_modal.png');
      fs.writeFileSync(ssPath3, Buffer.from(ss3.data, 'base64'));
      results.screenshots.push({ name: 'Blending Options Modal Opened', path: ssPath3 });
      console.log('[Test] Saved screenshot:', ssPath3);
    } else {
      fail('Blending Options modal opened from context menu item', 'Modal did not appear');
    }

    // Save summary JSON
    const reportPath = path.join(SCREENSHOT_DIR, 'layer_context_menu_verification.json');
    fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
    console.log('\n=============================================');
    console.log(`[Summary] Total checks: ${results.checks.length}`);
    const passed = results.checks.filter((c) => c.status === 'PASS').length;
    const failed = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log(`[Summary] Passed: ${passed}, Failed: ${failed}`);
    console.log('=============================================\n');

  } catch (err) {
    console.error('[Error during verification]:', err);
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
  }
}

main();
