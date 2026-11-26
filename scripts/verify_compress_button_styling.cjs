const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9574;
const PREVIEW_URL = 'http://127.0.0.1:4173/compress-image';
const SCREENSHOT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-compress-btn-' + Date.now());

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

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log('[Test] Launching Edge to test Compress Image results buttons...');
  const edgeArgs = [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${tmpProfile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--headless=new',
    '--disable-gpu',
    '--window-size=1440,900',
    'about:blank',
  ];

  const edgeProcess = spawn(edgePath, edgeArgs);
  let ws = null;
  let msgId = 1;

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const msg = JSON.stringify({ id, method, params });
      const timer = setTimeout(() => reject(new Error(`Timeout ${method}`)), 20000);
      const onMsg = (evt) => {
        try {
          const d = JSON.parse(evt.data.toString());
          if (d.id === id) {
            clearTimeout(timer);
            ws.removeEventListener('message', onMsg);
            if (d.error) reject(new Error(d.error.message || JSON.stringify(d.error)));
            else resolve(d.result);
          }
        } catch (e) { }
      };
      ws.addEventListener('message', onMsg);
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

    if (!pageTarget) throw new Error('Could not find Edge page target');

    const WebSocket = globalThis.WebSocket || require('ws');
    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((r) => (ws.onopen = r));

    await sendCommand('Page.enable');
    await sendCommand('Runtime.enable');

    console.log(`[Test] Navigating to ${PREVIEW_URL}...`);
    await sendCommand('Page.navigate', { url: PREVIEW_URL });
    await sleep(2500);

    // Dismiss cookie banner
    await evaluate(`(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
        const acceptBtn = Array.from(document.querySelectorAll('button')).find(
          (b) => b.textContent && b.textContent.includes('Accept All'),
        );
        if (acceptBtn) acceptBtn.click();
      } catch (e) {}
    })()`);
    await sleep(500);

    // Upload mock files
    const uploadRes = await evaluate(`(async () => {
      try {
        function makeMockImageBlob() {
          const c = document.createElement('canvas');
          c.width = 300;
          c.height = 300;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#8b5cf6';
          ctx.fillRect(0, 0, 300, 300);
          return new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.85));
        }

        const b1 = await makeMockImageBlob();
        const files = [
          new File([b1], 'PDS new logo (1).PNG', { type: 'image/jpeg' }),
          new File([b1], 'safety-first-logo-250.webp', { type: 'image/jpeg' }),
          new File([b1], 'Screenshot.png', { type: 'image/jpeg' }),
        ];

        // Find file input in MultiImageUploader
        const input = document.querySelector('input[type="file"]') || document.querySelector('[data-testid="multi-file-input"]');
        if (!input) return { ok: false, err: 'File input not found' };

        const dt = new DataTransfer();
        files.forEach(f => dt.items.add(f));
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, count: files.length };
      } catch (err) {
        return { ok: false, err: err.message };
      }
    })()`);

    console.log('[Upload Result]:', JSON.stringify(uploadRes));
    await sleep(1500);

    // Click "Compress Images" button
    const compressClicked = await evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Compress Images') || b.innerText.includes('Compress'));
      if (btn) { btn.click(); return true; }
      return false;
    })()`);
    console.log('[Compress Button Clicked]:', compressClicked);
    await sleep(4000);

    // Verify Results Container and Buttons
    const resultsData = await evaluate(`(() => {
      const title = document.querySelector('[data-testid="compress-container-title"]');
      const countBtn = document.querySelector('[data-testid="compress-download-all-count-btn"]');
      const zipBtn = document.querySelector('[data-testid="compress-download-all-zip-btn"]');
      const anotherBtn = document.querySelector('[data-testid="compress-another-btn"]');
      const cardsRow = document.querySelector('[data-testid="compressed-cards-row"]');

      if (!countBtn || !zipBtn) return { found: false };

      const countRect = countBtn.getBoundingClientRect();
      const countStyle = window.getComputedStyle(countBtn);

      return {
        found: true,
        titleText: title ? title.innerText.trim() : null,
        countText: countBtn.innerText.replace(/\\s+/g, ' ').trim(),
        zipText: zipBtn.innerText.replace(/\\s+/g, ' ').trim(),
        anotherText: anotherBtn ? anotherBtn.innerText.replace(/\\s+/g, ' ').trim() : null,
        countPadding: countStyle.padding,
        countWidth: Math.round(countRect.width),
        countHeight: Math.round(countRect.height),
        cardsCount: cardsRow ? cardsRow.children.length : 0,
        hasClosingParen: countBtn.innerText.includes(')'),
      };
    })()`);

    console.log('[Compress Results Data]:', JSON.stringify(resultsData, null, 2));

    if (resultsData.found && resultsData.hasClosingParen) {
      pass(
        'Compress Button Styling & Labels',
        `Title: "${resultsData.titleText}", Count Button: "${resultsData.countText}" (Width: ${resultsData.countWidth}px, Padding: ${resultsData.countPadding}, Parenthesis intact), ZIP Button: "${resultsData.zipText}", Another: "${resultsData.anotherText}"`,
      );
    } else {
      fail('Compress Button Styling & Labels', JSON.stringify(resultsData));
    }

    await captureScreenshot('test_compress_05_fixed_buttons');

    // Save report
    const reportPath = path.join(SCREENSHOT_DIR, 'compress_buttons_verification.json');
    fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
    console.log(`\nVerification finished. Saved: ${reportPath}`);
  } finally {
    try {
      edgeProcess.kill();
    } catch (e) { }
  }
}

main().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});

