const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ARTIFACT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const APP_URL = 'http://127.0.0.1:5180/edit-image';
const CDP_PORT = 9237;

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

function makeTestSvgDataUrl(bg, accent, label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="${bg}"/><circle cx="200" cy="140" r="80" fill="${accent}"/><text x="200" y="255" text-anchor="middle" font-size="24" fill="#ffffff" font-family="sans-serif">${label}</text></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.handlers = [];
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
      } else if (msg.method) {
        for (const h of this.handlers) h(msg);
      }
    };
  }
  onEvent(fn) {
    this.handlers.push(fn);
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
      await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ch });
      await this.send('Input.dispatchKeyEvent', { type: 'char', text: ch, unmodifiedText: ch });
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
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
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', `edge_assets_test_${Date.now()}`);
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

  const photo1Url = makeTestSvgDataUrl('#2563eb', '#f59e0b', 'Mountain');
  const photo2Url = makeTestSvgDataUrl('#059669', '#fde047', 'Ocean');

  let cdp;
  try {
    const target = await waitForCdp(CDP_PORT);
    cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/unsplash/*' }],
    });

    cdp.onEvent(async (msg) => {
      if (msg.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = msg.params;
      let body = '{}';
      if (request.url.includes('/api/unsplash/photos') || request.url.includes('/api/unsplash/search')) {
        body = JSON.stringify({
          page: 1,
          totalPages: 1,
          total: 2,
          results: [
            {
              id: 'mock-mountain-1',
              width: 800,
              height: 600,
              alt: 'Mountain Sunrise',
              thumbUrl: photo1Url,
              regularUrl: photo1Url,
              fullUrl: photo1Url,
              downloadLocation: 'https://api.unsplash.com/photos/mock-mountain-1/download',
              photographerName: 'Test Photographer',
              photographerUrl: 'https://unsplash.com',
            },
            {
              id: 'mock-ocean-2',
              width: 800,
              height: 600,
              alt: 'Ocean Waves',
              thumbUrl: photo2Url,
              regularUrl: photo2Url,
              fullUrl: photo2Url,
              downloadLocation: 'https://api.unsplash.com/photos/mock-ocean-2/download',
              photographerName: 'Ocean Creator',
              photographerUrl: 'https://unsplash.com',
            },
          ],
        });
      } else if (request.url.includes('/api/unsplash/download')) {
        body = JSON.stringify({ ok: true });
      }
      try {
        await cdp.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
          body: Buffer.from(body).toString('base64'),
        });
      } catch { }
    });

    await sleep(2000);

    // Dismiss cookie banner if present so it doesn't obscure screenshots
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Reject Non-Essential') || b.textContent.includes('Accept All'));
      if (btn) btn.click();
    })()`);

    // 1. Create blank canvas
    let ready = false;
    for (let i = 0; i < 40; i++) {
      ready = await cdp.eval(`Boolean(document.querySelector('[data-canvas-stage]') && window.__editorAddShape)`);
      if (ready) break;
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
    if (!ready) throw new Error('Editor did not become ready');
    await sleep(400);

    // 2. Verify Assets is closed by default & canvas size before/after open
    const closedByDefault = await cdp.eval(`!document.querySelector('[data-testid="assets-overlay"]')`);
    const stageBefore = await cdp.eval(`(() => { const r = document.querySelector('[data-canvas-stage]').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);

    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(400);
    const opened = await cdp.eval(`Boolean(document.querySelector('[data-testid="assets-overlay"]'))`);
    const stageWhileOpen = await cdp.eval(`(() => { const r = document.querySelector('[data-canvas-stage]').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
    check('1. Assets closed by default & opens as floating overlay', closedByDefault && opened);
    check('2. Canvas never changes size when Assets opens', stageBefore.w === stageWhileOpen.w && stageBefore.h === stageWhileOpen.h, JSON.stringify({ stageBefore, stageWhileOpen }));
    await cdp.screenshot('assets_01_photos_overlay');

    // Close via Escape and reopen
    await cdp.pressKey('Escape', 'Escape', 27);
    await sleep(250);
    const closedByEsc = await cdp.eval(`!document.querySelector('[data-testid="assets-overlay"]')`);
    check('3. Escape closes Assets overlay', closedByEsc);

    // 3. Reopen Assets, search for a photo & insert (normal image layer when no shape selected)
    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="assets-tab-photos"]').click()`);
    await sleep(350);
    await cdp.click(400, 220); // click search input or focus it
    await cdp.eval(`document.querySelector('[data-testid="assets-search-input"]').focus()`);
    await cdp.typeText('mountain');
    await sleep(500);
    await cdp.eval(`document.querySelector('[data-testid="asset-photo-mock-mountain-1"]').click()`);
    await sleep(600);
    const afterNormalPhoto = await cdp.eval(`(() => {
      const ls = window.__editorGetLayers();
      const img = ls.find(l => l.type === 'image');
      return { count: ls.length, hasImg: !!img, clippingMask: img?.clippingMask };
    })()`);
    check('4. Photo inserted as normal independent image layer when no shape selected', afterNormalPhoto.hasImg && !afterNormalPhoto.clippingMask, JSON.stringify(afterNormalPhoto));

    // 4. Search Material Symbol in Iconify (real API) and insert via click
    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="assets-tab-icons"]').click()`);
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="assets-search-input"]').focus()`);
    await cdp.typeText('home');
    await sleep(1600);
    const iconCount = await cdp.eval(`document.querySelectorAll('[data-testid^="asset-icon-"]').length`);
    await cdp.screenshot('assets_02_icons_search');
    check('5. Live Iconify search returns real icons', iconCount > 0, `iconCount=${iconCount}`);

    // Favorite the first icon before inserting
    await cdp.eval(`document.querySelector('[data-testid^="fav-btn-icon:"]')?.click()`);
    await sleep(150);

    // Double-click first icon to insert at center
    const firstIconCoords = await cdp.eval(`(() => {
      const el = document.querySelector('[data-testid^="asset-icon-"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`);
    await cdp.click(firstIconCoords.x, firstIconCoords.y, 2);
    await sleep(1200);
    const iconLayerInfo = await cdp.eval(`(() => {
      const ls = window.__editorGetLayers();
      const v = ls.find(l => l.shapeType === 'svg-asset');
      return v ? { id: v.id, shapeType: v.shapeType, elementsCount: v.svgElements?.length || 0, viewBox: v.svgViewBox } : null;
    })()`);
    check('6. Double-clicking Iconify icon inserts editable SVG vector layer', iconLayerInfo && iconLayerInfo.elementsCount > 0, JSON.stringify(iconLayerInfo));

    // Recolor and resize the icon layer
    if (iconLayerInfo) {
      await cdp.eval(`window.__editorUpdateLayer('${iconLayerInfo.id}', { fillColor: '#e11d48', width: 180, height: 180 }, true)`);
      await sleep(200);
      const updatedIcon = await cdp.eval(`window.__editorGetLayers().find(l => l.id === '${iconLayerInfo.id}')`);
      check('7. Inserted icon supports recoloring & resizing', updatedIcon.fillColor === '#e11d48' && updatedIcon.width === 180);
    }

    // 5. Search Illustration and insert
    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="assets-tab-illustrations"]').click()`);
    await sleep(200);
    await cdp.eval(`document.querySelector('[data-testid="assets-search-input"]').focus()`);
    await cdp.typeText('sparkle');
    await sleep(200);
    await cdp.eval(`document.querySelector('[data-testid="asset-illus-illus:sparkle-cluster"]').click()`);
    await sleep(400);
    const hasIllus = await cdp.eval(`window.__editorGetLayers().some(l => l.name === 'Sparkle Cluster' && l.shapeType === 'svg-asset')`);
    check('8. Search & insert SVG illustration layer', hasIllus);

    // 6. Test Favorites persistence & last selected tab memory
    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(300);
    const rememberedTab = await cdp.eval(`document.querySelector('[data-testid="assets-tab-illustrations"]')?.getAttribute('aria-selected')`);
    await cdp.eval(`document.querySelector('[data-testid="assets-tab-all"]').click()`);
    await sleep(200);
    await cdp.eval(`document.querySelector('[data-testid="assets-sidebar-favorites"]').click()`);
    await sleep(200);
    const favCount = await cdp.eval(`document.querySelectorAll('[data-testid^="asset-icon-"]').length`);
    await cdp.eval(`document.querySelector('[data-testid="assets-close-btn"]').click()`);
    await sleep(200);
    check('9. Favorites & last category persist across overlay close/reopen', rememberedTab === 'true' && favCount >= 1, `favCount=${favCount}`);

    // 7. CRITICAL: Create a rectangle, select it, and fill with Photo 1
    await cdp.eval(`window.__editorAddShape('rect', { name: 'Target Rect', x: 120, y: 120, width: 280, height: 220 })`);
    await sleep(300);
    const rectId = await cdp.eval(`window.__editorGetLayers().find(l => l.name === 'Target Rect').id`);
    await cdp.eval(`window.__editorSelectLayer('${rectId}')`);
    await sleep(200);
    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(300);
    await cdp.eval(`document.querySelector('[data-testid="assets-tab-photos"]').click()`);
    await sleep(400);
    const shapeHintVisible = await cdp.eval(`Boolean(document.querySelector('[data-testid="shape-fill-hint"]'))`);
    await cdp.eval(`document.querySelector('[data-testid="asset-photo-mock-mountain-1"]').click()`);
    await sleep(600);
    const rectClipped = await cdp.eval(`(() => {
      const ls = window.__editorGetLayers();
      const idx = ls.findIndex(l => l.id === '${rectId}');
      const next = ls[idx + 1];
      return { shapeHintVisible, clippedOk: Boolean(next && next.type === 'image' && next.clippingMask === true), nextId: next?.id };
    })()`);
    check('10. Filling selected rectangle creates clipped image layer immediately above it', rectClipped.shapeHintVisible && rectClipped.clippedOk, JSON.stringify(rectClipped));

    // 8. Move clipped image independently inside shape & resize base shape
    if (rectClipped.nextId) {
      await cdp.eval(`window.__editorUpdateLayer('${rectClipped.nextId}', { x: 160, y: 145 }, true)`);
      await cdp.eval(`window.__editorUpdateLayer('${rectId}', { width: 320, height: 260 }, true)`);
      await sleep(250);
      const afterIndependentEdit = await cdp.eval(`(() => {
        const ls = window.__editorGetLayers();
        const r = ls.find(l => l.id === '${rectId}');
        const img = ls.find(l => l.id === '${rectClipped.nextId}');
        return { rectW: r.width, rectX: r.x, imgX: img.x, imgClipped: img.clippingMask };
      })()`);
      check('11. Clipped photo moves independently & base shape resizes independently', afterIndependentEdit.rectW === 320 && afterIndependentEdit.rectX === 120 && afterIndependentEdit.imgX === 160 && afterIndependentEdit.imgClipped);
    }

    // 9. Create a circle and fill with Photo 2
    await cdp.eval(`window.__editorAddShape('circle', { name: 'Target Circle', x: 500, y: 140, width: 240, height: 240 })`);
    await sleep(300);
    const circleId = await cdp.eval(`window.__editorGetLayers().find(l => l.name === 'Target Circle').id`);
    await cdp.eval(`window.__editorSelectLayer('${circleId}')`);
    await sleep(200);
    await cdp.eval(`document.querySelector('[data-testid="tool-assets"]').click()`);
    await sleep(350);
    await cdp.eval(`document.querySelector('[data-testid="asset-photo-mock-ocean-2"]').click()`);
    await sleep(600);
    const circleClipped = await cdp.eval(`(() => {
      const ls = window.__editorGetLayers();
      const idx = ls.findIndex(l => l.id === '${circleId}');
      const next = ls[idx + 1];
      return Boolean(next && next.type === 'image' && next.clippingMask === true);
    })()`);
    check('12. Filling selected circle creates independent clipped photo above circle', circleClipped);
    await cdp.screenshot('assets_03_clipped_shapes_canvas');

    // 10. Test Undo & Redo
    const countBeforeUndo = await cdp.eval(`window.__editorGetLayers().length`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await sleep(300);
    const countAfterUndo = await cdp.eval(`window.__editorGetLayers().length`);
    check('13. Undo reverts inserted asset layer', countAfterUndo === countBeforeUndo - 1, `before=${countBeforeUndo}, after=${countAfterUndo}`);

    const passed = results.filter((r) => r.pass).length;
    console.log(`\nSummary: ${passed}/${results.length} checks passed.`);
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'assets_overlay_verification.json'), JSON.stringify({ passed, total: results.length, results }, null, 2));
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
