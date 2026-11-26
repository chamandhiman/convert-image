/**
 * Comprehensive Verification Script for Save and Export Shortcuts + Simplified Dialogs
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9482;
const PREVIEW_URL = 'http://127.0.0.1:4173/edit-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-shortcuts-' + Date.now());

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
  console.log('[Test] Launching Edge for Save and Export Shortcuts Verification...');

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

    // 1. Dismiss cookie consent banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`);
    await sleep(600);

    // 2. Initialize document by creating a new document via New Project modal
    console.log('[Test] Creating initial blank canvas project...');
    let hasNewProjectCard = await evaluate(`!!document.querySelector('[data-testid="welcome-card-new-project"]')`);
    if (hasNewProjectCard) {
      await evaluate(`document.querySelector('[data-testid="welcome-card-new-project"]').click()`);
      await sleep(800);

      const hasSubmit = await evaluate(`!!document.querySelector('[data-testid="new-project-submit-btn"]')`);
      if (hasSubmit) {
        await evaluate(`document.querySelector('[data-testid="new-project-submit-btn"]').click()`);
      }
      await sleep(2500);
    }

    // Verify document canvas stage is ready
    const hasCanvasStage = await evaluate(`Boolean(document.querySelector('[data-canvas-stage="true"]'))`);
    if (hasCanvasStage) {
      pass('Canvas and Editor Loaded', 'data-canvas-stage is active');
    } else {
      fail('Canvas and Editor Loaded', 'Canvas stage element not found');
    }

    // 2. Track downloads
    await evaluate(`
      (function() {
        window.__capturedDownloads = [];
        const originalCreateElement = document.createElement.bind(document);
        document.createElement = function(tagName) {
          const el = originalCreateElement(tagName);
          if (tagName.toLowerCase() === 'a') {
            const originalClick = el.click.bind(el);
            el.click = function() {
              if (el.download) {
                window.__capturedDownloads.push({
                  filename: el.download,
                  href: el.href,
                  timestamp: Date.now()
                });
              }
              return originalClick();
            };
          }
          return el;
        };
      })()
    `);

    // 3. Test File Menu items & badges
    console.log('[Test] Checking File menu items and shortcut badges...');
    await evaluate(`
      (function() {
        const fileBtn = document.querySelector('[data-testid="menu-btn-file"]');
        if (fileBtn) fileBtn.click();
      })()
    `);
    await sleep(400);

    const fileMenuInfo = await evaluate(`
      (function() {
        const saveProj = document.querySelector('[data-testid="menu-file-save-project"]');
        const saveProjAs = document.querySelector('[data-testid="menu-file-save-project-as"]');
        const exportAs = document.querySelector('[data-testid="menu-file-export-as"]');

        return {
          hasSaveProject: Boolean(saveProj),
          saveProjectText: saveProj?.textContent || '',
          hasSaveProjectAs: Boolean(saveProjAs),
          saveProjectAsText: saveProjAs?.textContent || '',
          hasExportAs: Boolean(exportAs),
          exportAsText: exportAs?.textContent || '',
        };
      })()
    `);

    if (fileMenuInfo.hasSaveProject && fileMenuInfo.saveProjectText.includes('Ctrl+S')) {
      pass('File Menu: Save Project (Ctrl+S)', fileMenuInfo.saveProjectText);
    } else {
      fail('File Menu: Save Project (Ctrl+S)', JSON.stringify(fileMenuInfo));
    }

    if (fileMenuInfo.hasSaveProjectAs && fileMenuInfo.saveProjectAsText.includes('Ctrl+Shift+S')) {
      pass('File Menu: Save Project As... (Ctrl+Shift+S)', fileMenuInfo.saveProjectAsText);
    } else {
      fail('File Menu: Save Project As... (Ctrl+Shift+S)', JSON.stringify(fileMenuInfo));
    }

    if (fileMenuInfo.hasExportAs && fileMenuInfo.exportAsText.includes('Ctrl+Alt+Shift+S')) {
      pass('File Menu: Export As... (Ctrl+Alt+Shift+S)', fileMenuInfo.exportAsText);
    } else {
      fail('File Menu: Export As... (Ctrl+Alt+Shift+S)', JSON.stringify(fileMenuInfo));
    }

    // Close menu by toggling file menu button again and blurring
    await evaluate(`
      (function() {
        const fileBtn = document.querySelector('[data-testid="menu-btn-file"]');
        if (fileBtn && fileBtn.getAttribute('aria-expanded') === 'true') {
          fileBtn.click();
        }
        document.activeElement?.blur?.();
      })()
    `);
    await sleep(400);

    // 4. Test Ctrl + Shift + S → Save Project As modal
    console.log('[Test] Testing Ctrl + Shift + S shortcut...');
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 's',
        code: 'KeyS',
        ctrlKey: true,
        shiftKey: true,
        altKey: false,
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(500);

    const saveModalInfo = await evaluate(`
      (function() {
        const modal = document.querySelector('[data-testid="save-project-modal"]');
        if (!modal) return { isOpen: false };

        const title = modal.querySelector('#save-project-title')?.textContent?.trim() || '';
        const input = modal.querySelector('[data-testid="input-project-filename"]')?.value || '';
        const hasFeaturesCard = Boolean(modal.querySelector('.featuresCard') || modal.querySelector('[class*="featuresCard"]'));
        const hasCheckmarks = modal.querySelectorAll('svg').length;
        const cancelBtn = Boolean(modal.querySelector('[data-testid="btn-cancel-save-project-footer"]') || modal.querySelector('button[type="button"]'));
        const saveBtn = Boolean(modal.querySelector('[data-testid="btn-confirm-save-project"]'));

        return {
          isOpen: true,
          title,
          input,
          hasFeaturesCard,
          cancelBtn,
          saveBtn,
        };
      })()
    `);

    if (saveModalInfo.isOpen && saveModalInfo.title === 'Save Project As') {
      pass('Ctrl+Shift+S Opens Save Project As Modal', `Title: ${saveModalInfo.title}, Filename: ${saveModalInfo.input}`);
    } else {
      fail('Ctrl+Shift+S Opens Save Project As Modal', JSON.stringify(saveModalInfo));
    }

    if (!saveModalInfo.hasFeaturesCard) {
      pass('Save Project As Modal Simplified (Unnecessary featuresCard removed)');
    } else {
      fail('Save Project As Modal Simplified', 'featuresCard still present');
    }

    await captureScreenshot('test_shortcut_01_save_project_as_modal.png');

    // Close Save Project modal with Escape key
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(400);

    const modalClosedAfterEsc = await evaluate(`!document.querySelector('[data-testid="save-project-modal"]')`);
    if (modalClosedAfterEsc) {
      pass('Save Project Modal Closes on Escape');
    } else {
      fail('Save Project Modal Closes on Escape');
    }

    // 5. Test Ctrl + S (Save Project):
    // For untitled document, Ctrl + S must open Save Project As dialog
    console.log('[Test] Testing Ctrl + S for Untitled project...');
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 's',
        code: 'KeyS',
        ctrlKey: true,
        shiftKey: false,
        altKey: false,
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(500);

    const saveModalOpenedForUntitled = await evaluate(`Boolean(document.querySelector('[data-testid="save-project-modal"]'))`);
    if (saveModalOpenedForUntitled) {
      pass('Ctrl+S on Untitled Project Opens Save Project As Modal');
    } else {
      fail('Ctrl+S on Untitled Project Opens Save Project As Modal');
    }

    // Enter a filename and save
    await evaluate(`
      (function() {
        const input = document.querySelector('[data-testid="input-project-filename"]');
        if (input) {
          const proto = Object.getPrototypeOf(input);
          const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
          setter.call(input, 'BrandingDesign.psd');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const saveBtn = document.querySelector('[data-testid="btn-confirm-save-project"]');
        if (saveBtn) saveBtn.click();
      })()
    `);
    await sleep(1500);

    // Verify PSD download was triggered
    const downloads = await evaluate(`window.__capturedDownloads || []`);
    const psdDownload = downloads.find((d) => d.filename.endsWith('.psd'));
    if (psdDownload) {
      pass('Save Project Triggers PSD Download', `Downloaded: ${psdDownload.filename}`);
    } else {
      fail('Save Project Triggers PSD Download', `Downloads: ${JSON.stringify(downloads)}`);
    }

    await captureScreenshot('test_shortcut_02_project_saved.png');

    // 6. Test Ctrl + S for already saved project (must directly update/save, NOT open modal)
    console.log('[Test] Testing Ctrl + S on already saved project...');
    const downloadsCountBefore = downloads.length;
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 's',
        code: 'KeyS',
        ctrlKey: true,
        shiftKey: false,
        altKey: false,
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(1200);

    const saveModalReopened = await evaluate(`Boolean(document.querySelector('[data-testid="save-project-modal"]'))`);
    const downloadsAfterCtrlS = await evaluate(`window.__capturedDownloads || []`);
    if (!saveModalReopened && downloadsAfterCtrlS.length > downloadsCountBefore) {
      pass('Ctrl+S on Existing Project Directly Saves PSD Without Modal', `Total downloads: ${downloadsAfterCtrlS.length}`);
    } else {
      fail('Ctrl+S on Existing Project Directly Saves PSD Without Modal', `modalOpened: ${saveModalReopened}, downloads: ${downloadsAfterCtrlS.length}`);
    }

    // 7. Test Ctrl + Alt + Shift + S → Export As modal
    console.log('[Test] Testing Ctrl + Alt + Shift + S shortcut...');
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 's',
        code: 'KeyS',
        ctrlKey: true,
        shiftKey: true,
        altKey: true,
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(500);

    const exportModalInfo = await evaluate(`
      (function() {
        const modal = document.querySelector('[data-testid="export-as-modal"]');
        if (!modal) return { isOpen: false };

        const title = modal.querySelector('[data-testid="export-as-title"], #export-as-title')?.textContent?.trim() || '';
        const subtitle = modal.querySelector('[data-testid="export-as-subtitle"], p')?.textContent?.trim() || '';
        const filenameInput = modal.querySelector('[data-testid="input-export-filename"]')?.value || '';
        const formatSelect = modal.querySelector('[data-testid="select-export-format"]');
        const selectedFormat = formatSelect?.value || '';
        const options = formatSelect ? Array.from(formatSelect.options).map(o => o.text) : [];
        const qualityInput = modal.querySelector('[data-testid="input-export-quality"]')?.value || '';
        const qualityDisplay = modal.querySelector('[data-testid="export-quality-value"]')?.textContent?.trim() || '';
        const sizeText = modal.querySelector('[data-testid="export-document-size"]')?.textContent?.trim() || '';
        const cancelBtn = Boolean(modal.querySelector('[data-testid="btn-cancel-export"]'));
        const exportBtn = Boolean(modal.querySelector('[data-testid="btn-confirm-export"]'));

        return {
          isOpen: true,
          title,
          subtitle,
          filenameInput,
          selectedFormat,
          options,
          qualityInput,
          qualityDisplay,
          sizeText,
          cancelBtn,
          exportBtn,
        };
      })()
    `);

    if (exportModalInfo.isOpen && exportModalInfo.title === 'Export As') {
      pass('Ctrl+Alt+Shift+S Opens Export As Modal', `Title: ${exportModalInfo.title}`);
    } else {
      fail('Ctrl+Alt+Shift+S Opens Export As Modal', JSON.stringify(exportModalInfo));
    }

    if (exportModalInfo.subtitle && exportModalInfo.subtitle.includes('Save your design in a different format')) {
      pass('Export As Modal Subtitle matches mockup', exportModalInfo.subtitle);
    } else {
      fail('Export As Modal Subtitle matches mockup', exportModalInfo.subtitle || '');
    }

    if (exportModalInfo.selectedFormat === 'image/png' && exportModalInfo.options.some(o => o.includes('PNG (Recommended)'))) {
      pass('Export As Default Format is PNG (Recommended) - Never PSD');
    } else {
      fail('Export As Default Format is PNG (Recommended)', JSON.stringify(exportModalInfo.options));
    }

    if (exportModalInfo.sizeText.includes('px')) {
      pass('Export As Displays Document Dimensions', exportModalInfo.sizeText);
    } else {
      fail('Export As Displays Document Dimensions', exportModalInfo.sizeText);
    }

    await captureScreenshot('test_shortcut_03_export_as_modal.png');

    // 8. Test Exporting as PNG
    console.log('[Test] Testing Export as PNG...');
    await evaluate(`
      (function() {
        const input = document.querySelector('[data-testid="input-export-filename"]');
        if (input) {
          const proto = Object.getPrototypeOf(input);
          const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
          setter.call(input, 'TransparentLogo');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const exportBtn = document.querySelector('[data-testid="btn-confirm-export"]');
        if (exportBtn) exportBtn.click();
      })()
    `);
    await sleep(1500);

    const downloadsAfterPng = await evaluate(`window.__capturedDownloads || []`);
    const pngDownload = downloadsAfterPng.find((d) => d.filename.endsWith('.png') && d.filename.includes('TransparentLogo'));
    if (pngDownload) {
      pass('Export As Generates PNG Image', `Downloaded: ${pngDownload.filename}`);
    } else {
      fail('Export As Generates PNG Image', JSON.stringify(downloadsAfterPng));
    }

    // 9. Test Export As JPG with Quality setting
    console.log('[Test] Testing Export As JPG with Quality slider...');
    // Reopen Export As modal
    await evaluate(`
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: 's',
        code: 'KeyS',
        ctrlKey: true,
        shiftKey: true,
        altKey: true,
        bubbles: true,
        cancelable: true
      }));
    `);
    await sleep(500);

    await evaluate(`
      (function() {
        const formatSelect = document.querySelector('[data-testid="select-export-format"]');
        if (formatSelect) {
          formatSelect.value = 'image/jpeg';
          formatSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const qualitySlider = document.querySelector('[data-testid="input-export-quality"]');
        if (qualitySlider) {
          const proto = Object.getPrototypeOf(qualitySlider);
          const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
          setter.call(qualitySlider, '85');
          qualitySlider.dispatchEvent(new Event('input', { bubbles: true }));
          qualitySlider.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const input = document.querySelector('[data-testid="input-export-filename"]');
        if (input) {
          const proto = Object.getPrototypeOf(input);
          const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
          setter.call(input, 'HeroImage');
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(400);

    const qualityVal = await evaluate(`document.querySelector('[data-testid="export-quality-value"]')?.textContent?.trim()`);
    if (qualityVal === '85%') {
      pass('Quality Slider Controls Percentage Display', qualityVal);
    } else {
      fail('Quality Slider Controls Percentage Display', `Value: ${qualityVal}`);
    }

    await captureScreenshot('test_shortcut_04_export_as_jpg_quality.png');

    // Click Export
    await evaluate(`
      (function() {
        const exportBtn = document.querySelector('[data-testid="btn-confirm-export"]');
        if (exportBtn) exportBtn.click();
      })()
    `);
    await sleep(1500);

    const downloadsAfterJpg = await evaluate(`window.__capturedDownloads || []`);
    const jpgDownload = downloadsAfterJpg.find((d) => d.filename.endsWith('.jpg') && d.filename.includes('HeroImage'));
    if (jpgDownload) {
      pass('Export As Generates Flattened JPG Image', `Downloaded: ${jpgDownload.filename}`);
    } else {
      fail('Export As Generates Flattened JPG Image', JSON.stringify(downloadsAfterJpg));
    }

    // 10. Test that shortcuts do NOT conflict with typing in text fields
    console.log('[Test] Testing shortcut suppression when typing in text input...');
    // Create a temporary input element in DOM to test focus suppression
    await evaluate(`
      (function() {
        const testInput = document.createElement('input');
        testInput.type = 'text';
        testInput.id = 'test-typing-input';
        testInput.style.position = 'fixed';
        testInput.style.top = '10px';
        testInput.style.right = '10px';
        testInput.style.zIndex = '99999';
        testInput.value = 'Typing some text here...';
        document.body.appendChild(testInput);
        testInput.focus();
      })()
    `);
    await sleep(300);

    // Dispatch Ctrl+S while focused on input
    await evaluate(`
      (function() {
        const testInput = document.getElementById('test-typing-input');
        testInput.dispatchEvent(new KeyboardEvent('keydown', {
          key: 's',
          code: 'KeyS',
          ctrlKey: true,
          shiftKey: false,
          altKey: false,
          bubbles: true,
          cancelable: true
        }));
      })()
    `);
    await sleep(400);

    // Dispatch Ctrl+Shift+S while focused on input
    await evaluate(`
      (function() {
        const testInput = document.getElementById('test-typing-input');
        testInput.dispatchEvent(new KeyboardEvent('keydown', {
          key: 's',
          code: 'KeyS',
          ctrlKey: true,
          shiftKey: true,
          altKey: false,
          bubbles: true,
          cancelable: true
        }));
      })()
    `);
    await sleep(400);

    // Dispatch Ctrl+Alt+Shift+S while focused on input
    await evaluate(`
      (function() {
        const testInput = document.getElementById('test-typing-input');
        testInput.dispatchEvent(new KeyboardEvent('keydown', {
          key: 's',
          code: 'KeyS',
          ctrlKey: true,
          shiftKey: true,
          altKey: true,
          bubbles: true,
          cancelable: true
        }));
      })()
    `);
    await sleep(400);

    const neitherModalOpened = await evaluate(`
      !document.querySelector('[data-testid="save-project-modal"]') &&
      !document.querySelector('[data-testid="export-as-modal"]')
    `);

    if (neitherModalOpened) {
      pass('No Shortcut Conflict During Active Text Typing (Inputs/Textareas Guarded)');
    } else {
      fail('No Shortcut Conflict During Active Text Typing', 'Modal opened while typing in input');
    }

    await captureScreenshot('test_shortcut_05_input_focus_no_trigger.png');

    // Clean up test input
    await evaluate(`
      const el = document.getElementById('test-typing-input');
      if (el) el.remove();
    `);

    // 11. Final summary
    console.log('\n==================================================');
    console.log('   VERIFICATION RESULTS SUMMARY');
    console.log('==================================================');
    const passes = results.checks.filter((c) => c.status === 'PASS').length;
    const fails = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log(`Passed: ${passes} / ${results.checks.length}`);
    console.log(`Failed: ${fails} / ${results.checks.length}`);

    fs.writeFileSync(
      path.join(SCREENSHOT_DIR, 'save_export_verification.json'),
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
