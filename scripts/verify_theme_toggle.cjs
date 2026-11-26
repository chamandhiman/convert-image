const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ARTIFACT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const APP_URL = 'http://127.0.0.1:5180/edit-image';
const CDP_PORT = 9238;

function findEdgePath() {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Microsoft Edge not found');
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function waitForCdp(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const list = await getJson(`http://127.0.0.1:${port}/json/list`);
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for CDP');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    };
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error('Eval error: ' + JSON.stringify(res.exceptionDetails));
    }
    return res.result ? res.result.value : undefined;
  }
  async screenshot(name) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, `${name}.png`);
    fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
    return outPath;
  }
  close() {
    this.ws.close();
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForEditorReady(cdp) {
  for (let i = 0; i < 40; i++) {
    const ready = await cdp.eval(`Boolean(document.querySelector('[data-canvas-stage]') && window.__editorAddShape)`);
    if (ready) return true;
    const hasWelcome = await cdp.eval(`Boolean(document.querySelector('[data-testid="preset-card-ig-post"], [data-testid="welcome-card-new-project"]'))`);
    if (hasWelcome) {
      await cdp.eval(`
        const card = document.querySelector('[data-testid="preset-card-ig-post"]') || document.querySelector('[data-testid="welcome-card-new-project"]');
        card?.click();
        setTimeout(() => document.querySelector('[data-testid="new-project-submit-btn"]')?.click(), 300);
      `);
    }
    await sleep(500);
  }
  return false;
}

async function run() {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `edge_theme_test_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const edge = spawn(findEdgePath(), [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-fre',
    '--guest',
    `--user-data-dir=${userDataDir}`,
    '--window-size=1440,900',
    APP_URL,
  ]);

  const results = [];
  const check = (name, pass, detail = '') => {
    results.push({ name, pass: !!pass, detail });
    console.log(`${pass ? '[PASS]' : '[FAIL]'} ${name}${detail ? ' — ' + detail : ''}`);
  };

  let cdp;
  try {
    const target = await waitForCdp(CDP_PORT);
    cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await sleep(2000);

    // Dismiss cookie banner if present
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Reject Non-Essential') || b.textContent.includes('Accept All'));
      if (btn) btn.click();
    })()`);

    const ready = await waitForEditorReady(cdp);
    check('1. Editor loads cleanly in default Light mode', ready && (await cdp.eval(`document.documentElement.getAttribute('data-editor-theme')`)) === 'light');

    // Add artwork to canvas to verify canvas independence
    await cdp.eval(`window.__editorAddShape('rect', { name: 'Purple Box', x: 200, y: 200, width: 220, height: 180, fillColor: '#7c3aed' })`);
    await sleep(300);
    const lightLayersCount = await cdp.eval(`window.__editorGetLayers().length`);

    const lightBtnTitle = await cdp.eval(`document.querySelector('[data-testid="theme-toggle-btn"]')?.getAttribute('title')`);
    const lightHeaderBg = await cdp.eval(`getComputedStyle(document.querySelector('header')).backgroundColor`);
    check('2. Moon toggle button present with "Switch to Dark Mode" tooltip', lightBtnTitle === 'Switch to Dark Mode', `title=${lightBtnTitle}, headerBg=${lightHeaderBg}`);
    await cdp.screenshot('theme_01_light_mode');

    // Switch to Dark mode
    await cdp.eval(`document.querySelector('[data-testid="theme-toggle-btn"]').click()`);
    await sleep(300);

    const darkMetrics = await cdp.eval(`(() => {
      const theme = document.documentElement.getAttribute('data-editor-theme');
      const title = document.querySelector('[data-testid="theme-toggle-btn"]')?.getAttribute('title');
      const headerBg = getComputedStyle(document.querySelector('header')).backgroundColor;
      const viewportBg = getComputedStyle(document.querySelector('[data-testid="canvas-viewport"]')).backgroundColor;
      const sidebarBg = getComputedStyle(document.querySelector('[class*="rightWorkspace"]')).backgroundColor;
      const stageBg = getComputedStyle(document.querySelector('[data-canvas-stage]')).backgroundColor;
      const layersCount = window.__editorGetLayers().length;
      return { theme, title, headerBg, viewportBg, sidebarBg, stageBg, layersCount };
    })()`);

    check(
      '3. Clicking Moon activates Dark mode across header, viewport & sidebar without altering canvas or document layers',
      darkMetrics.theme === 'dark' &&
        darkMetrics.title === 'Switch to Light Mode' &&
        darkMetrics.headerBg === 'rgb(17, 17, 17)' &&
        darkMetrics.viewportBg === 'rgb(24, 24, 24)' &&
        darkMetrics.sidebarBg === 'rgb(27, 27, 27)' &&
        darkMetrics.layersCount === lightLayersCount,
      JSON.stringify(darkMetrics)
    );
    await cdp.screenshot('theme_02_dark_mode');

    // Open Assets Overlay in Dark Mode and verify dark background
    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(300);
    const assetsDarkBg = await cdp.eval(`getComputedStyle(document.querySelector('[data-testid="assets-overlay"]')).backgroundColor`);
    check('4. Assets overlay inherits Dark mode', assetsDarkBg === 'rgb(37, 37, 37)', `assetsBg=${assetsDarkBg}`);
    await cdp.screenshot('theme_03_dark_assets_overlay');
    await cdp.eval(`document.querySelector('[data-testid="assets-close-btn"]').click()`);
    await sleep(200);

    // Reload page and verify Dark mode persists via localStorage
    await cdp.send('Page.reload');
    for (let i = 0; i < 30; i++) {
      await sleep(300);
      const hasBtn = await cdp.eval(`Boolean(document.querySelector('[data-testid="theme-toggle-btn"]'))`);
      if (hasBtn) break;
    }
    const persistedTheme = await cdp.eval(`document.documentElement.getAttribute('data-editor-theme')`);
    const storedTheme = await cdp.eval(`localStorage.getItem('image_convert_editor_theme')`);
    check('5. Refresh preserves Dark mode preference', persistedTheme === 'dark' && storedTheme === 'dark', `persisted=${persistedTheme}`);

    // Click Sun icon to restore Light mode
    await cdp.eval(`document.querySelector('[data-testid="theme-toggle-btn"]').click()`);
    await sleep(250);
    const restoredLight = await cdp.eval(`document.documentElement.getAttribute('data-editor-theme')`);
    const restoredHeaderBg = await cdp.eval(`getComputedStyle(document.querySelector('header')).backgroundColor`);
    check('6. Clicking Sun restores Light mode immediately', restoredLight === 'light' && restoredHeaderBg === 'rgb(255, 255, 255)', `theme=${restoredLight}, headerBg=${restoredHeaderBg}`);

    const passed = results.filter((r) => r.pass).length;
    console.log(`\nSummary: ${passed}/${results.length} checks passed.`);
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'theme_toggle_verification.json'), JSON.stringify({ passed, total: results.length, results }, null, 2));
    if (passed !== results.length) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    edge.kill('SIGTERM');
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

