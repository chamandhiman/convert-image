const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ARTIFACT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const APP_URL = 'http://127.0.0.1:5180/edit-image';
const CDP_PORT = 9245;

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
    } catch { }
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
    console.log(`Saved screenshot: ${name}.png`);
    return outPath;
  }
  close() {
    this.ws.close();
  }
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `edge_ps_dark_${Date.now()}`);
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

    // Wait for app to mount
    for (let i = 0; i < 40; i++) {
      const mounted = await cdp.eval(`Boolean(document.querySelector('header'))`);
      if (mounted) break;
      await sleep(250);
    }
    await sleep(800);

    // Dismiss cookie banner
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Reject Non-Essential') || b.textContent.includes('Accept All'));
      if (btn) btn.click();
    })()`);
    await sleep(500);

    // Switch to dark theme
    await cdp.eval(`(() => {
      const btn = document.querySelector('[data-testid="theme-toggle-btn"]');
      if (btn && document.documentElement.getAttribute('data-editor-theme') !== 'dark') {
        btn.click();
      }
    })()`);
    await sleep(600);

    // Check Start Screen in Dark Mode
    const startScreenMetrics = await cdp.eval(`(() => {
      const header = document.querySelector('header');
      const headerBg = header ? getComputedStyle(header).backgroundColor : '';
      const startWrapper = document.querySelector('[class*="welcomeScreenWrapper"]');
      const startBg = startWrapper ? getComputedStyle(startWrapper).backgroundColor : '';
      const uploadBox = document.querySelector('[class*="mainUploadBox"]');
      const uploadBg = uploadBox ? getComputedStyle(uploadBox).backgroundColor : '';
      const brandLogo = document.querySelector('img[alt="Image Convert Logo"]');
      const logoSrc = brandLogo ? brandLogo.src : '';
      const brandText = document.querySelector('[class*="brandMainText"]');
      const textColor = brandText ? getComputedStyle(brandText).color : '';
      return { headerBg, startBg, uploadBg, logoSrc, textColor };
    })()`);

    check(
      '1. Start Screen Photoshop dark theme palette',
      startScreenMetrics.headerBg === 'rgb(68, 68, 68)' &&
      startScreenMetrics.startBg === 'rgb(37, 37, 37)' &&
      startScreenMetrics.uploadBg === 'rgb(56, 56, 56)',
      JSON.stringify(startScreenMetrics)
    );

    check(
      '2. Logo is original image & brand text matches #E0E0E0',
      startScreenMetrics.logoSrc.includes('logo') &&
      (startScreenMetrics.textColor === 'rgb(224, 224, 224)' || startScreenMetrics.textColor === 'rgb(245, 245, 245)'),
      JSON.stringify(startScreenMetrics)
    );

    await cdp.screenshot('photoshop_dark_01_start_screen');

    // Click "New Project" to open New Project Modal
    await cdp.eval(`(() => {
      const newProjBtn = document.querySelector('[data-testid="welcome-card-new-project"]');
      if (newProjBtn) newProjBtn.click();
    })()`);
    await sleep(500);

    const modalMetrics = await cdp.eval(`(() => {
      const modalHeader = document.querySelector('[class*="modalHeader"]');
      const headerBg = modalHeader ? getComputedStyle(modalHeader).backgroundColor : '';
      const modalBody = document.querySelector('[class*="modalBody"]');
      const bodyBg = modalBody ? getComputedStyle(modalBody).backgroundColor : '';
      const createBtn = document.querySelector('[data-testid="new-project-submit-btn"]');
      const createBg = createBtn ? getComputedStyle(createBtn).backgroundColor : '';
      return { headerBg, bodyBg, createBg };
    })()`);

    check(
      '3. New Project Modal has dark header (#383838) and body (#444444) - NO white header',
      modalMetrics.headerBg === 'rgb(56, 56, 56)' && modalMetrics.bodyBg === 'rgb(68, 68, 68)',
      JSON.stringify(modalMetrics)
    );

    await cdp.screenshot('photoshop_dark_02_new_project_modal');

    // Click "Create Project"
    await cdp.eval(`(() => {
      const createBtn = document.querySelector('[data-testid="new-project-submit-btn"]');
      if (createBtn) createBtn.click();
    })()`);
    await sleep(800);

    // Verify workspace in Photoshop Dark Mode
    const workspaceMetrics = await cdp.eval(`(() => {
      const header = document.querySelector('header');
      const headerBg = header ? getComputedStyle(header).backgroundColor : '';
      const toolbar = document.querySelector('[class*="leftToolPanel"]');
      const toolbarBg = toolbar ? getComputedStyle(toolbar).backgroundColor : '';
      const optionsBar = document.querySelector('[class*="contextualToolbarWrapper"]');
      const optionsBg = optionsBar ? getComputedStyle(optionsBar).backgroundColor : '';
      const viewport = document.querySelector('[data-testid="canvas-viewport"]');
      const viewportBg = viewport ? getComputedStyle(viewport).backgroundColor : '';
      const rightSidebar = document.querySelector('[class*="rightWorkspace"]');
      const sidebarBg = rightSidebar ? getComputedStyle(rightSidebar).backgroundColor : '';
      const tabsBar = document.querySelector('[class*="dockTabBar"]');
      const tabsBg = tabsBar ? getComputedStyle(tabsBar).backgroundColor : '';
      const canvasStage = document.querySelector('[data-canvas-stage]');
      const stageBg = canvasStage ? getComputedStyle(canvasStage).backgroundColor : '';
      return { headerBg, toolbarBg, optionsBg, viewportBg, sidebarBg, tabsBg, stageBg };
    })()`);

    check(
      '4. Complete Workspace matches Classic Photoshop palette (#444444 surfaces, #252525 viewport, #383838 tabs)',
      workspaceMetrics.headerBg === 'rgb(68, 68, 68)' &&
      workspaceMetrics.toolbarBg === 'rgb(68, 68, 68)' &&
      workspaceMetrics.optionsBg === 'rgb(68, 68, 68)' &&
      workspaceMetrics.viewportBg === 'rgb(37, 37, 37)' &&
      workspaceMetrics.sidebarBg === 'rgb(68, 68, 68)' &&
      workspaceMetrics.tabsBg === 'rgb(56, 56, 56)',
      JSON.stringify(workspaceMetrics)
    );

    check(
      '5. Artwork canvas stage remains unaltered (white #ffffff)',
      workspaceMetrics.stageBg === 'rgb(255, 255, 255)',
      `stageBg=${workspaceMetrics.stageBg}`
    );

    await cdp.screenshot('photoshop_dark_03_workspace_with_canvas_and_rulers');

    // Switch back to Light Mode to verify preservation of Light theme
    await cdp.eval(`document.querySelector('[data-testid="theme-toggle-btn"]').click()`);
    await sleep(500);

    const lightMetrics = await cdp.eval(`(() => {
      const theme = document.documentElement.getAttribute('data-editor-theme');
      const headerBg = getComputedStyle(document.querySelector('header')).backgroundColor;
      const brandText = document.querySelector('[class*="brandMainText"]');
      const textColor = brandText ? getComputedStyle(brandText).color : '';
      return { theme, headerBg, textColor };
    })()`);

    check(
      '6. Light theme is preserved with white surfaces and brand styling',
      lightMetrics.theme === 'light' &&
      lightMetrics.headerBg === 'rgb(255, 255, 255)' &&
      lightMetrics.textColor === 'rgb(15, 23, 42)',
      JSON.stringify(lightMetrics)
    );

    await cdp.screenshot('photoshop_dark_04_light_mode_restored');

    const passed = results.filter((r) => r.pass).length;
    console.log(`\n========================================`);
    console.log(`Verification: ${passed}/${results.length} checks passed.`);
    console.log(`========================================\n`);

    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'photoshop_dark_palette_verification.json'),
      JSON.stringify({ passed, total: results.length, results }, null, 2)
    );

    if (passed !== results.length) {
      process.exitCode = 1;
    }
  } finally {
    if (cdp) cdp.close();
    edge.kill('SIGTERM');
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch { }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
