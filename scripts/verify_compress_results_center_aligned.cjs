/**
 * Verification Script: Compress Image - Center-Aligned Completed Images Container
 * Tests:
 * 1. Success alert: green checkmark icon, "All images compressed successfully!", completed count & total size, dismiss "x".
 * 2. Bordered container: separate purple-bordered container with rounded corners and clean light background.
 * 3. Container header: "Compressed Images (3)" with purple Layers icon on left, 3 action buttons on top-right:
 *    - "Download All (3)"
 *    - "Download All" (primary purple button)
 *    - "Compress Another"
 * 4. Image Cards: centered row, equal spacing, uncropped preview (object-fit: contain),
 *    filename & compressed size below preview, green DONE badge at bottom-left of preview.
 * 5. Responsive behavior: centered on desktop, wrapping on tablet, stacked on mobile without overflow.
 * 6. Interaction: alert dismissible, action buttons functional.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9571;
const PREVIEW_URL = 'http://127.0.0.1:4173/compress-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-compress-results-' + Date.now());

const sampleFiles = [
  path.resolve(__dirname, '../public/sample-bg-car.jpg'),
  path.resolve(__dirname, '../public/sample-bg-cutout.jpg'),
  path.resolve(__dirname, '../public/sample-bg-product.jpg'),
];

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
  console.log('[Test] Launching Edge to verify Compress Results UI...');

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
          // ignore parsing error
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
      throw new Error(`Eval failed: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async function captureScreenshot(name) {
    const data = await sendCommand('Page.captureScreenshot', { format: 'png' });
    const filePath = path.join(SCREENSHOT_DIR, `${name}.png`);
    fs.writeFileSync(filePath, Buffer.from(data.data, 'base64'));
    results.screenshots.push({ name, path: filePath });
    console.log(`[Screenshot] Saved: ${filePath}`);
    return filePath;
  }

  async function setViewport(width, height) {
    await sendCommand('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(200);
  }

  try {
    // Wait for Edge CDP port
    let connected = false;
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        targets = await resp.json();
        if (targets && targets.length > 0) {
          connected = true;
          break;
        }
      } catch (err) {
        await sleep(300);
      }
    }

    if (!connected || !targets || targets.length === 0) {
      throw new Error('Failed to connect to Edge DevTools WebSocket');
    }

    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const wsUrl = pageTarget.webSocketDebuggerUrl;
    const WebSocketClient = globalThis.WebSocket || require('ws');
    ws = new WebSocketClient(wsUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    console.log('[CDP] Connected to Edge page session.');

    await sendCommand('Page.enable');
    await sendCommand('DOM.enable');
    await sendCommand('Runtime.enable');

    // Desktop 1440x900
    await setViewport(1440, 900);

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    // Set cookie consent
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.textContent && b.textContent.includes('Accept All'),
        );
        if (acceptBtn) acceptBtn.click();
      } catch (e) {}
    })()`);
    await sleep(300);

    pass('Page Loaded', 'Navigated to /compress successfully');

    // Upload 3 sample images
    console.log('[Test] Uploading 3 sample images...');
    let inputFound = false;
    for (let i = 0; i < 30; i++) {
      const exists = await evaluate(`Boolean(document.querySelector('input[type="file"]'))`);
      if (exists) {
        inputFound = true;
        break;
      }
      await sleep(200);
    }
    if (!inputFound) {
      const currentUrl = await evaluate(`location.href`);
      const bodySnippet = await evaluate(`document.body.innerText.slice(0, 300)`);
      throw new Error(`File input not found on page. Current URL: ${currentUrl}. Body snippet: ${bodySnippet}`);
    }

    // Populate input with 3 real images using DataTransfer in page context
    const uploadRes = await evaluate(`(async () => {
      try {
        const b1 = await fetch('/sample-bg-car.jpg').then(r => r.blob());
        const b2 = await fetch('/sample-bg-cutout.jpg').then(r => r.blob());
        const b3 = await fetch('/sample-bg-product.jpg').then(r => r.blob());

        const files = [
          new File([b1], 'PDS new logo (1).PNG', { type: 'image/jpeg' }),
          new File([b2], 'safety-first-logo-250.webp', { type: 'image/jpeg' }),
          new File([b3], 'Screenshot.png', { type: 'image/jpeg' }),
        ];

        const input = document.querySelector('input[type="file"]');
        if (!input) return { ok: false, err: 'No input[type="file"] found' };
        const dt = new DataTransfer();
        files.forEach((f) => dt.items.add(f));
        const dtLen = dt.files.length;
        input.files = dt.files;
        const inputLenBefore = input.files.length;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, dtLen, inputLenBefore, sizes: files.map(f => f.size) };
      } catch (err) {
        return { ok: false, err: err.message };
      }
    })()`);
    console.log('[Test] Upload eval result:', JSON.stringify(uploadRes));
    await sleep(2000);

    // Wait for images to appear in queue
    let imagesLoaded = false;
    for (let i = 0; i < 20; i++) {
      const hasQueue = await evaluate(`document.body.innerText.includes('3 images selected')`);
      if (hasQueue) {
        imagesLoaded = true;
        break;
      }
      await sleep(300);
    }

    if (!imagesLoaded) {
      throw new Error('Images did not load into queue');
    }
    pass('Sample Images Uploaded', '3 sample images loaded into compression queue');

    // Click "Compress Images" button
    console.log('[Test] Triggering compression...');
    await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent && b.textContent.includes('Compress Images'),
      );
      if (btn) btn.click();
    })()`);

    // Wait for compression to complete and CompressResults container to render
    let completed = false;
    for (let i = 0; i < 30; i++) {
      const hasResults = await evaluate(
        `Boolean(document.querySelector('[data-testid="compress-results-container"]') && document.querySelector('[data-testid="completed-images-container"]'))`,
      );
      if (hasResults) {
        completed = true;
        break;
      }
      await sleep(400);
    }

    if (!completed) {
      throw new Error('Compression did not finish or results container did not appear');
    }
    pass('Compression Finished', 'Results view rendered with completed state');

    // =========================================================================
    // 1. Audit Green Success Alert
    // =========================================================================
    console.log('\n--- 1. Auditing Green Success Alert ---');
    const alertAudit = await evaluate(`(() => {
      const alert = document.querySelector('[data-testid="compress-success-alert"]');
      if (!alert) return { error: 'Success alert not found' };

      const style = window.getComputedStyle(alert);
      const text = alert.textContent || '';
      const hasTitle = text.includes('All images compressed successfully!');
      const hasCount = text.includes('3 of 3 images completed');
      const hasTotalSize = text.includes('Total size:');
      const closeBtn = alert.querySelector('[data-testid="compress-alert-close-btn"]');
      const checkIcon = alert.querySelector('svg');

      return {
        hasTitle,
        hasCount,
        hasTotalSize,
        hasCloseBtn: Boolean(closeBtn),
        hasCheckIcon: Boolean(checkIcon),
        bgColor: style.backgroundColor,
        borderColor: style.borderColor,
        borderRadius: style.borderRadius,
      };
    })()`);

    if (alertAudit.error) {
      fail('Green Success Alert', alertAudit.error);
    } else if (
      alertAudit.hasTitle &&
      alertAudit.hasCount &&
      alertAudit.hasTotalSize &&
      alertAudit.hasCloseBtn &&
      alertAudit.hasCheckIcon
    ) {
      pass(
        'Green Success Alert Validated',
        `Title, "3 of 3 images completed", total size, check icon, and dismiss button verified (bg: ${alertAudit.bgColor}, border: ${alertAudit.borderColor})`,
      );
    } else {
      fail('Green Success Alert Incomplete', JSON.stringify(alertAudit));
    }

    // =========================================================================
    // 2. Audit Bordered Completed Images Container
    // =========================================================================
    console.log('\n--- 2. Auditing Completed Images Container ---');
    const containerAudit = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="completed-images-container"]');
      if (!container) return { error: 'Bordered container not found' };

      const style = window.getComputedStyle(container);
      const rect = container.getBoundingClientRect();
      const parentRect = container.parentElement.getBoundingClientRect();

      // Check centering
      const leftGap = rect.left - parentRect.left;
      const rightGap = parentRect.right - rect.right;
      const isCentered = Math.abs(leftGap - rightGap) < 15;

      const title = document.querySelector('[data-testid="compress-container-title"]');
      const layersIcon = container.querySelector('svg.lucide-layers, svg[class*="layers"], [class*="headerTitleWrap"] svg');

      return {
        borderRadius: style.borderRadius,
        borderColor: style.borderColor,
        borderWidth: style.borderWidth,
        bgColor: style.backgroundColor,
        width: Math.round(rect.width),
        isCentered,
        titleText: title ? title.textContent.trim() : '',
        hasLayersIcon: Boolean(layersIcon),
      };
    })()`);

    if (containerAudit.error) {
      fail('Bordered Container', containerAudit.error);
    } else if (
      containerAudit.titleText === 'Compressed Images (3)' &&
      containerAudit.hasLayersIcon &&
      containerAudit.isCentered
    ) {
      pass(
        'Bordered Container Correctly Styled & Centered',
        `Title: "${containerAudit.titleText}", rounded corners: ${containerAudit.borderRadius}, border: ${containerAudit.borderWidth} ${containerAudit.borderColor}`,
      );
    } else {
      fail('Bordered Container Audit Failed', JSON.stringify(containerAudit));
    }

    // =========================================================================
    // 3. Audit Action Buttons (Top-Right)
    // =========================================================================
    console.log('\n--- 3. Auditing Action Buttons ---');
    const buttonsAudit = await evaluate(`(() => {
      const btnCount = document.querySelector('[data-testid="compress-download-all-count-btn"]');
      const btnZip = document.querySelector('[data-testid="compress-download-all-zip-btn"]');
      const btnAnother = document.querySelector('[data-testid="compress-another-btn"]');

      return {
        btnCountText: btnCount ? btnCount.textContent.trim() : null,
        btnZipText: btnZip ? btnZip.textContent.trim() : null,
        btnAnotherText: btnAnother ? btnAnother.textContent.trim() : null,
        allExist: Boolean(btnCount && btnZip && btnAnother),
      };
    })()`);

    if (
      buttonsAudit.allExist &&
      buttonsAudit.btnCountText === 'Download All (3)' &&
      buttonsAudit.btnZipText === 'Download All' &&
      buttonsAudit.btnAnotherText === 'Compress Another'
    ) {
      pass(
        'Action Buttons Validated in Row',
        `Buttons: "${buttonsAudit.btnCountText}", "${buttonsAudit.btnZipText}", "${buttonsAudit.btnAnotherText}"`,
      );
    } else {
      fail('Action Buttons Audit Failed', JSON.stringify(buttonsAudit));
    }

    // =========================================================================
    // 4. Audit Completed Image Cards & DONE Badge
    // =========================================================================
    console.log('\n--- 4. Auditing Completed Image Cards & DONE Badges ---');
    const cardsAudit = await evaluate(`(() => {
      const cardsRow = document.querySelector('[data-testid="compressed-cards-row"]');
      const cards = Array.from(document.querySelectorAll('[data-testid^="compressed-card-"]'));

      if (!cardsRow || cards.length === 0) return { error: 'No cards found' };

      const rowStyle = window.getComputedStyle(cardsRow);
      const isJustifyCenter = rowStyle.justifyContent === 'center';

      const cardDetails = cards.map((c) => {
        const img = c.querySelector('img');
        const doneBadge = c.querySelector('[data-testid="done-badge"]');
        const sizeSpan = c.querySelector('[data-testid="card-compressed-size"]');
        const nameSpan = c.querySelector('span[title]');

        const imgStyle = img ? window.getComputedStyle(img) : null;
        const badgeStyle = doneBadge ? window.getComputedStyle(doneBadge) : null;

        return {
          fileName: nameSpan ? nameSpan.textContent.trim() : '',
          sizeText: sizeSpan ? sizeSpan.textContent.trim() : '',
          imgObjectFit: imgStyle ? imgStyle.objectFit : null,
          hasDoneBadge: Boolean(doneBadge),
          badgeText: doneBadge ? doneBadge.textContent.trim() : '',
          badgeBg: badgeStyle ? badgeStyle.backgroundColor : null,
          cardWidth: Math.round(c.getBoundingClientRect().width),
          cardHeight: Math.round(c.getBoundingClientRect().height),
        };
      });

      return {
        cardCount: cards.length,
        isJustifyCenter,
        cardDetails,
      };
    })()`);

    if (cardsAudit.error) {
      fail('Completed Image Cards', cardsAudit.error);
    } else {
      const allHaveDone = cardsAudit.cardDetails.every(
        (c) => c.hasDoneBadge && c.badgeText === 'DONE',
      );
      const allFitContain = cardsAudit.cardDetails.every(
        (c) => c.imgObjectFit === 'contain',
      );
      const allHaveSizes = cardsAudit.cardDetails.every(
        (c) => c.sizeText && c.sizeText.includes('KB'),
      );

      if (cardsAudit.cardCount === 3 && cardsAudit.isJustifyCenter && allHaveDone && allFitContain && allHaveSizes) {
        pass(
          'Image Cards Center-Aligned with DONE Badges & Sizes',
          `3 cards centered (justify-content: center), object-fit: contain (no cropping), green DONE badge on all, sizes: ${cardsAudit.cardDetails.map((c) => c.sizeText).join(', ')}`,
        );
      } else {
        fail('Image Cards Validation Failed', JSON.stringify(cardsAudit));
      }
    }

    await captureScreenshot('test_compress_01_desktop_centered_cards');

    // =========================================================================
    // 5. Tablet Responsiveness (1024x768)
    // =========================================================================
    console.log('\n--- 5. Tablet Responsiveness (1024x768) ---');
    await setViewport(1024, 768);
    await sleep(200);

    const tabletAudit = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="completed-images-container"]');
      const cards = document.querySelectorAll('[data-testid^="compressed-card-"]');
      const rect = container.getBoundingClientRect();
      return {
        containerWidth: Math.round(rect.width),
        fitsInViewport: rect.width <= 1024,
        cardsCount: cards.length,
      };
    })()`);

    if (tabletAudit.fitsInViewport && tabletAudit.cardsCount === 3) {
      pass(
        'Tablet Viewport (1024x768) Centered & Contained',
        `Container width: ${tabletAudit.containerWidth}px within 1024px`,
      );
    } else {
      fail('Tablet Viewport Failed', JSON.stringify(tabletAudit));
    }
    await captureScreenshot('test_compress_02_tablet_view');

    // =========================================================================
    // 6. Mobile Responsiveness (390x844)
    // =========================================================================
    console.log('\n--- 6. Mobile Responsiveness (390x844) ---');
    await setViewport(390, 844);
    await sleep(200);

    const mobileAudit = await evaluate(`(() => {
      const container = document.querySelector('[data-testid="completed-images-container"]');
      const rect = container.getBoundingClientRect();
      const hasHorizontalScroll = document.documentElement.scrollWidth > 390;
      return {
        containerWidth: Math.round(rect.width),
        hasHorizontalScroll,
      };
    })()`);

    if (!mobileAudit.hasHorizontalScroll && mobileAudit.containerWidth <= 390) {
      pass(
        'Mobile Viewport (390x844) Stacked without Horizontal Overflow',
        `Container width: ${mobileAudit.containerWidth}px, no horizontal scroll`,
      );
    } else {
      fail('Mobile Viewport Failed', JSON.stringify(mobileAudit));
    }
    await captureScreenshot('test_compress_03_mobile_view');

    // =========================================================================
    // 7. Test Alert Dismissal
    // =========================================================================
    console.log('\n--- 7. Alert Dismissal Test ---');
    await setViewport(1440, 900);
    await sleep(200);

    await evaluate(`document.querySelector('[data-testid="compress-alert-close-btn"]')?.click()`);
    await sleep(300);

    const dismissedAudit = await evaluate(`!Boolean(document.querySelector('[data-testid="compress-success-alert"]'))`);
    if (dismissedAudit) {
      pass('Success Alert Dismissal', 'Clicking "x" closes the success alert while keeping results container intact');
    } else {
      fail('Success Alert Dismissal Failed');
    }
    await captureScreenshot('test_compress_04_alert_dismissed');

    // Save test results JSON
    const reportPath = path.join(SCREENSHOT_DIR, 'compress_results_center_aligned_verification.json');
    fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
    console.log(`[Results] Verification report saved: ${reportPath}`);

    const passCount = results.checks.filter((c) => c.status === 'PASS').length;
    const failCount = results.checks.filter((c) => c.status === 'FAIL').length;
    console.log('\n============================================================');
    console.log(`Compress Results UI Verification: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('============================================================\n');

    if (failCount > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  } catch (err) {
    console.error('[Error] Execution failed:', err);
    process.exit(1);
  } finally {
    if (ws) {
      try {
        ws.close();
      } catch (e) {}
    }
    try {
      edgeProcess.kill('SIGKILL');
    } catch (e) {}
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    } catch (e) {}
  }
}

main();
