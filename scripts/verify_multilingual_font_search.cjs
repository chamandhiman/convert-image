const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ARTIFACT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const APP_URL = 'http://127.0.0.1:5180/edit-image';
const CDP_PORT = 9236;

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
  async click(x, y, clickCount = 1) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount });
  }
  async typeText(text) {
    for (const ch of text) {
      await this.send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, unmodifiedText: ch });
      await this.send('Input.dispatchKeyEvent', { type: 'char', text: ch, unmodifiedText: ch });
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', text: ch, unmodifiedText: ch });
    }
  }
  async pressKey(key, code, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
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

async function run() {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `edge_font_test_${Date.now()}`);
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
    await sleep(2500);

    // 1. Create blank canvas
    const newBlankClicked = await cdp.eval(`(() => {
      const btns = [...document.querySelectorAll('button')];
      const b = btns.find(x => x.textContent.includes('Create New') || x.textContent.includes('Blank Canvas'));
      if (b) { b.click(); return true; }
      return false;
    })()`);
    await sleep(600);
    await cdp.eval(`(() => {
      const btns = [...document.querySelectorAll('button')];
      const b = btns.find(x => x.textContent.trim() === 'Create' || x.textContent.includes('Create Canvas'));
      if (b) { b.click(); return true; }
      return false;
    })()`);
    await sleep(1000);

    // 2. Select Text Tool and create Layer 1
    const textToolCoords = await cdp.eval(`(() => {
      const el = document.querySelector('[data-testid="tool-btn-text"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`);
    check('1. Blank canvas & Text tool ready', !!textToolCoords && newBlankClicked);
    await cdp.click(textToolCoords.x, textToolCoords.y);
    await sleep(300);

    const canvasCenter = await cdp.eval(`(() => {
      const el = document.querySelector('[data-testid="canvas-viewport"], canvas');
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * 0.45, y: r.top + r.height * 0.35 };
    })()`);
    await cdp.click(canvasCenter.x, canvasCenter.y);
    await sleep(300);
    await cdp.typeText('Hello World');
    await sleep(200);
    // Commit Layer 1 by clicking outside
    await cdp.click(canvasCenter.x - 150, canvasCenter.y - 100);
    await sleep(300);
    // Re-select Layer 1 on canvas so text toolbar shows
    await cdp.click(canvasCenter.x + 15, canvasCenter.y + 8);
    await sleep(300);

    // 3. Open Font Family Dropdown
    const triggerCoords = await cdp.eval(`(() => {
      const el = document.querySelector('[data-testid="font-select-trigger"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`);
    check('2. Font trigger found in contextual toolbar', !!triggerCoords);
    await cdp.click(triggerCoords.x, triggerCoords.y);
    await sleep(300);

    const flyoutMetrics = await cdp.eval(`(() => {
      const fly = document.querySelector('[data-testid="font-dropdown-flyout"]');
      const tb = document.querySelector('[class*="contextualToolbarWrapper"]');
      if (!fly) return null;
      const r = fly.getBoundingClientRect();
      const headings = [...fly.querySelectorAll('[class*="sectionHeading"]')].map(h => h.textContent.trim());
      return {
        height: r.height,
        width: r.width,
        right: r.right,
        vw: window.innerWidth,
        toolbarScrollWidth: tb ? tb.scrollWidth : 0,
        toolbarClientWidth: tb ? tb.clientWidth : 0,
        headings,
      };
    })()`);
    check(
      '3. Portaled flyout visible, unclipped & all 3 sections shown',
      flyoutMetrics &&
      flyoutMetrics.height > 250 &&
      flyoutMetrics.right <= flyoutMetrics.vw &&
      flyoutMetrics.headings.includes('General Fonts') &&
      flyoutMetrics.headings.includes('Indian Languages') &&
      flyoutMetrics.headings.includes('International Languages'),
      JSON.stringify(flyoutMetrics)
    );
    await cdp.screenshot('font_01_categorized_dropdown');

    // 4. Live search character-by-character for "popp" -> Poppins
    const searchInputCoords = await cdp.eval(`(() => {
      const el = document.querySelector('[data-testid="font-search-input"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`);
    await cdp.click(searchInputCoords.x, searchInputCoords.y);
    await sleep(100);
    await cdp.typeText('popp');
    await sleep(150);
    const poppResults = await cdp.eval(`(() => {
      const fly = document.querySelector('[data-testid="font-dropdown-flyout"]');
      return [...fly.querySelectorAll('[data-font-name]')].map(el => el.getAttribute('data-font-name'));
    })()`);
    check('4. Live keystroke search "popp" shows Poppins immediately', poppResults.includes('Poppins'), JSON.stringify(poppResults));
    await cdp.screenshot('font_02_search_popp');

    // 5. Clear search -> restores categories
    await cdp.eval(`document.querySelector('[data-testid="font-search-clear"]').click()`);
    await sleep(150);
    const restoredCount = await cdp.eval(`document.querySelectorAll('[data-testid="font-dropdown-flyout"] [data-font-name]').length`);
    check('5. Clearing search restores full font library', restoredCount > 150, `count=${restoredCount}`);

    // 6. Search "Hindi" -> all 9 Hindi fonts
    await cdp.click(searchInputCoords.x, searchInputCoords.y);
    await cdp.typeText('Hindi');
    await sleep(150);
    const hindiFonts = await cdp.eval(`[...document.querySelectorAll('[data-testid="font-dropdown-flyout"] [data-font-name]')].map(e => e.getAttribute('data-font-name'))`);
    const requiredHindi = ['Noto Sans Devanagari', 'Noto Serif Devanagari', 'Hind', 'Mukta', 'Kalam', 'Tiro Devanagari Hindi', 'Yatra One', 'Rozha One', 'Anek Devanagari'];
    const allHindiPresent = requiredHindi.every((f) => hindiFonts.includes(f));
    check('6. Search "Hindi" returns all 9 Devanagari fonts', allHindiPresent, JSON.stringify(hindiFonts));
    await cdp.screenshot('font_03_search_hindi');

    // 7. Search "Devanagari"
    await cdp.eval(`document.querySelector('[data-testid="font-search-clear"]').click()`);
    await sleep(100);
    await cdp.typeText('Devanagari');
    await sleep(150);
    const devFonts = await cdp.eval(`[...document.querySelectorAll('[data-testid="font-dropdown-flyout"] [data-font-name]')].map(e => e.getAttribute('data-font-name'))`);
    check('7. Search "Devanagari" returns Devanagari fonts', devFonts.includes('Noto Sans Devanagari') && devFonts.includes('Rozha One'));

    // 8. Search "Punjabi" -> all 8 Punjabi fonts
    await cdp.eval(`document.querySelector('[data-testid="font-search-clear"]').click()`);
    await sleep(100);
    await cdp.typeText('Punjabi');
    await sleep(150);
    const punjabiFonts = await cdp.eval(`[...document.querySelectorAll('[data-testid="font-dropdown-flyout"] [data-font-name]')].map(e => e.getAttribute('data-font-name'))`);
    const requiredPunjabi = ['Noto Sans Gurmukhi', 'Noto Serif Gurmukhi', 'Anek Gurmukhi', 'Baloo Paaji 2', 'Mukta Mahee', 'Tiro Gurmukhi', 'Langar', 'Braah One'];
    const allPunjabiPresent = requiredPunjabi.every((f) => punjabiFonts.includes(f));
    check('8. Search "Punjabi" returns all 8 Gurmukhi fonts', allPunjabiPresent, JSON.stringify(punjabiFonts));
    await cdp.screenshot('font_04_search_punjabi');

    // 9. Search "Gurmukhi"
    await cdp.eval(`document.querySelector('[data-testid="font-search-clear"]').click()`);
    await sleep(100);
    await cdp.typeText('Gurmukhi');
    await sleep(150);
    const gurmukhiFonts = await cdp.eval(`[...document.querySelectorAll('[data-testid="font-dropdown-flyout"] [data-font-name]')].map(e => e.getAttribute('data-font-name'))`);
    check('9. Search "Gurmukhi" returns Gurmukhi fonts', gurmukhiFonts.includes('Noto Sans Gurmukhi') && gurmukhiFonts.includes('Langar'));

    // 10. Search nonsense -> "No fonts found"
    await cdp.eval(`document.querySelector('[data-testid="font-search-clear"]').click()`);
    await sleep(100);
    await cdp.typeText('zzzznotafont');
    await sleep(150);
    const noResultsText = await cdp.eval(`document.querySelector('[data-testid="font-no-results"]')?.textContent?.trim()`);
    check('10. Empty search state shows "No fonts found"', noResultsText === 'No fonts found', noResultsText);

    // 11. Keyboard navigation: ArrowDown + Enter on Hindi fonts
    await cdp.eval(`document.querySelector('[data-testid="font-search-clear"]').click()`);
    await sleep(100);
    await cdp.typeText('Hindi');
    await sleep(150);
    await cdp.pressKey('ArrowDown', 'ArrowDown', 40);
    await sleep(100);
    await cdp.pressKey('Enter', 'Enter', 13);
    await sleep(600);
    const triggerAfterEnter = await cdp.eval(`document.querySelector('[data-testid="font-select-trigger"]')?.textContent?.trim()`);
    const flyoutClosed = await cdp.eval(`!document.querySelector('[data-testid="font-dropdown-flyout"]')`);
    check('11. ArrowDown + Enter applies highlighted Hindi font & closes dropdown', flyoutClosed && triggerAfterEnter === 'Noto Serif Devanagari', triggerAfterEnter);

    // 12. Update Layer 1 text to Hindi and create Layer 2 with Punjabi font & text
    // Double-click Layer 1 to edit
    await cdp.click(canvasCenter.x + 15, canvasCenter.y + 8, 2);
    await sleep(250);
    await cdp.eval(`(() => {
      const ta = document.querySelector('textarea[data-testid="canvas-text-editor"], textarea');
      if (ta) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, 'नमस्ते दुनिया');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await sleep(200);
    await cdp.click(canvasCenter.x - 150, canvasCenter.y - 100);
    await sleep(300);

    // Create Layer 2 below Layer 1
    await cdp.click(textToolCoords.x, textToolCoords.y);
    await sleep(200);
    await cdp.click(canvasCenter.x, canvasCenter.y + 110);
    await sleep(250);
    await cdp.eval(`(() => {
      const ta = document.querySelector('textarea[data-testid="canvas-text-editor"], textarea');
      if (ta) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await sleep(200);
    await cdp.click(canvasCenter.x - 150, canvasCenter.y - 100);
    await sleep(300);

    // Select Layer 2 and apply Noto Sans Gurmukhi via search dropdown
    await cdp.click(canvasCenter.x + 15, canvasCenter.y + 118);
    await sleep(250);
    await cdp.click(triggerCoords.x, triggerCoords.y);
    await sleep(200);
    await cdp.click(searchInputCoords.x, searchInputCoords.y);
    await cdp.typeText('Noto Sans Gurmukhi');
    await sleep(150);
    await cdp.pressKey('Enter', 'Enter', 13);
    await sleep(1200);

    const layer2Font = await cdp.eval(`document.querySelector('[data-testid="font-select-trigger"]')?.textContent?.trim()`);
    // Switch back to Layer 1 and verify independent font
    await cdp.click(canvasCenter.x + 15, canvasCenter.y + 8);
    await sleep(300);
    const layer1Font = await cdp.eval(`document.querySelector('[data-testid="font-select-trigger"]')?.textContent?.trim()`);
    check(
      '12. Independent fonts preserved across Hindi & Punjabi text layers',
      layer1Font === 'Noto Serif Devanagari' && layer2Font === 'Noto Sans Gurmukhi',
      `layer1=${layer1Font}, layer2=${layer2Font}`
    );
    await cdp.screenshot('font_05_hindi_and_punjabi_layers');

    const passed = results.filter((r) => r.pass).length;
    console.log(`\nSummary: ${passed}/${results.length} checks passed.`);
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'multilingual_font_verification.json'), JSON.stringify({ passed, total: results.length, results }, null, 2));
    if (passed !== results.length) process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    edge.kill('SIGTERM');
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
