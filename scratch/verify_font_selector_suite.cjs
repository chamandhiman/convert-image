const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9778;
const PREVIEW_URL = 'http://localhost:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-font-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1440,900',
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
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalExpr(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }

  async function clickAt(x, y) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async function clickSelector(selector) {
    const pt = await evalExpr(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!pt) throw new Error(`Missing element for selector: ${selector}`);
    await clickAt(pt.x, pt.y);
    return pt;
  }

  async function typeText(str) {
    await send('Input.insertText', { text: str });
  }

  async function selectFlyoutTool(slotId, toolId) {
    await clickSelector(`[data-testid="corner-trigger-${slotId}"]`);
    await sleep(200);
    await clickSelector(`[data-testid="tool-${toolId}"]`);
    await sleep(200);
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const resp = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        const list = await resp.json();
        const pageTarget = list.find((t) => t.type === 'page');
        if (pageTarget?.webSocketDebuggerUrl) {
          wsUrl = pageTarget.webSocketDebuggerUrl;
          break;
        }
      } catch { }
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');

    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });

    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(2000);

    // Dismiss cookie consent if present
    await evalExpr(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const accept = btns.find(b => /accept|agree|got it|ok/i.test(b.textContent || ''));
      if (accept) accept.click();
    })()`);
    await sleep(300);

    // Load canvas via sample photo
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    if (!fileInput?.nodeId) throw new Error('File input not found');
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1500);

    const stage = await evalExpr(`(() => {
      const s = document.querySelector('[data-canvas-stage="true"]');
      if (!s) return null;
      const r = s.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    })()`);
    if (!stage) throw new Error('Stage not found');

    // 1. Check no-layer-selected behavior: select Text tool (without clicking canvas yet), open font dropdown, pick Roboto, verify 0 text layers created
    await selectFlyoutTool('slot-text', 'text');
    await sleep(200);
    const initialTextLayers = await evalExpr(`document.querySelectorAll('[data-layer-type="text"]').length`);
    await clickSelector('[data-testid="font-select-trigger"]');
    await sleep(250);

    // Verify exact 5 category tabs
    const tabs = await evalExpr(`(() => {
      const container = document.querySelector('[data-testid="font-category-tabs"]');
      if (!container) return null;
      return Array.from(container.querySelectorAll('button')).map(b => ({
        text: b.textContent.trim(),
        testId: b.getAttribute('data-testid'),
      }));
    })()`);
    console.log('1. Category tabs:', JSON.stringify(tabs));
    const expectedTabs = ['All', 'Basic', 'Google Fonts', 'Hindi', 'Punjabi'];
    if (!tabs || tabs.length !== 5 || !expectedTabs.every((t, i) => tabs[i].text === t)) {
      throw new Error(`Expected exactly 5 tabs ${JSON.stringify(expectedTabs)}, got ${JSON.stringify(tabs)}`);
    }

    // Select Roboto with no layer selected -> should NOT create a text layer
    await clickSelector('[data-testid="font-cat-basic"]');
    await sleep(250);
    const basicCheck = await evalExpr(`(() => {
      const items = Array.from(document.querySelectorAll('[data-font-name]')).map(el => el.getAttribute('data-font-name'));
      return { count: items.length, hasInter: items.includes('Inter'), hasRoboto: items.includes('Roboto'), hasPoppins: items.includes('Poppins'), hasArial: items.includes('Arial') };
    })()`);
    console.log('2. Basic fonts check:', JSON.stringify(basicCheck));
    if (!basicCheck.hasInter || !basicCheck.hasRoboto || !basicCheck.hasPoppins || !basicCheck.hasArial) {
      throw new Error('Basic category missing expected fonts: ' + JSON.stringify(basicCheck));
    }

    await clickSelector('[data-font-name="Roboto"]');
    await sleep(400);
    const textLayersAfterNoSelect = await evalExpr(`document.querySelectorAll('[data-layer-type="text"]').length`);
    if (textLayersAfterNoSelect !== initialTextLayers) {
      throw new Error(`Expected no new text layer when none selected, got ${textLayersAfterNoSelect} vs ${initialTextLayers}`);
    }
    console.log('3. No-layer-selected guard: PASS');

    // 2. Create a text layer and type Hindi text
    await clickAt(stage.left + 120, stage.top + 120);
    await sleep(200);
    await typeText('नमस्ते दुनिया');
    await sleep(200);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', modifiers: 2 });
    await sleep(250);

    // Open font selector and switch to Hindi tab
    await clickSelector('[data-testid="font-select-trigger"]');
    await sleep(250);
    await clickSelector('[data-testid="font-cat-hindi"]');
    await sleep(300);

    const hindiInfo = await evalExpr(`(() => {
      const noto = document.querySelector('[data-font-name="Noto Sans Devanagari"]');
      return {
        exists: Boolean(noto),
        text: noto ? noto.textContent : null,
      };
    })()`);
    console.log('4. Hindi tab check:', JSON.stringify(hindiInfo));
    if (!hindiInfo.exists || !hindiInfo.text.includes('नमस्ते दुनिया')) {
      throw new Error('Hindi tab missing Noto Sans Devanagari or नमस्ते दुनिया sample: ' + JSON.stringify(hindiInfo));
    }

    await clickSelector('[data-font-name="Noto Sans Devanagari"]');
    await sleep(800);

    const appliedHindi = await evalExpr(`(() => {
      const trigger = document.querySelector('[data-testid="font-select-trigger"]');
      const layerEl = document.querySelector('[data-text-content="true"]');
      return {
        triggerText: trigger?.textContent?.trim(),
        fontFamily: layerEl ? getComputedStyle(layerEl).fontFamily : null,
        textContent: layerEl?.textContent,
      };
    })()`);
    console.log('5. Applied Hindi font:', JSON.stringify(appliedHindi));
    if (!appliedHindi.triggerText?.includes('Noto Sans Devanagari') || !appliedHindi.fontFamily?.includes('Noto Sans Devanagari')) {
      throw new Error('Hindi font was not applied to text layer: ' + JSON.stringify(appliedHindi));
    }

    // 3. Switch to Punjabi tab and apply Baloo Paaji 2
    await clickSelector('[data-testid="font-select-trigger"]');
    await sleep(250);
    await clickSelector('[data-testid="font-cat-punjabi"]');
    await sleep(300);

    const punjabiInfo = await evalExpr(`(() => {
      const baloo = document.querySelector('[data-font-name="Baloo Paaji 2"]');
      const notoG = document.querySelector('[data-font-name="Noto Sans Gurmukhi"]');
      return {
        hasBaloo: Boolean(baloo),
        balooText: baloo ? baloo.textContent : null,
        hasNotoG: Boolean(notoG),
      };
    })()`);
    console.log('6. Punjabi tab check:', JSON.stringify(punjabiInfo));
    if (!punjabiInfo.hasBaloo || !punjabiInfo.hasNotoG || !punjabiInfo.balooText.includes('ਸਤ ਸ੍ਰੀ ਅਕਾਲ')) {
      throw new Error('Punjabi tab missing expected Gurmukhi fonts or sample: ' + JSON.stringify(punjabiInfo));
    }

    await clickSelector('[data-font-name="Baloo Paaji 2"]');
    await sleep(800);

    const appliedPunjabi = await evalExpr(`(() => {
      const trigger = document.querySelector('[data-testid="font-select-trigger"]');
      const layerEl = document.querySelector('[data-text-content="true"]');
      return {
        triggerText: trigger?.textContent?.trim(),
        fontFamily: layerEl ? getComputedStyle(layerEl).fontFamily : null,
      };
    })()`);
    console.log('7. Applied Punjabi font:', JSON.stringify(appliedPunjabi));
    if (!appliedPunjabi.triggerText?.includes('Baloo Paaji 2') || !appliedPunjabi.fontFamily?.includes('Baloo Paaji 2')) {
      throw new Error('Punjabi font was not applied to text layer: ' + JSON.stringify(appliedPunjabi));
    }

    // 4. Test Search in All tab + Empty state
    await clickSelector('[data-testid="font-select-trigger"]');
    await sleep(200);
    await clickSelector('[data-testid="font-cat-all"]');
    await sleep(200);
    await clickSelector('[data-testid="font-search-input"]');
    await typeText('Mukta');
    await sleep(200);
    const muktaResults = await evalExpr(`Array.from(document.querySelectorAll('[data-font-name]')).map(el => el.getAttribute('data-font-name'))`);
    console.log('8. Search "Mukta":', JSON.stringify(muktaResults));
    if (!muktaResults.includes('Mukta') || !muktaResults.includes('Mukta Mahee')) {
      throw new Error('Search for Mukta failed: ' + JSON.stringify(muktaResults));
    }

    // Clear search and test empty state
    await evalExpr(`(() => {
      const inp = document.querySelector('[data-testid="font-search-input"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'zzzznotafontzzzz');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(200);
    const noResults = await evalExpr(`document.querySelector('[data-testid="font-no-results"]')?.textContent || null`);
    console.log('9. Empty search state:', JSON.stringify(noResults));
    if (!noResults) {
      throw new Error('Expected empty state [data-testid="font-no-results"] to appear');
    }

    console.log('FONT SELECTOR SUITE: PASS');
  } finally {
    if (ws) ws.close();
    edgeProcess.kill();
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch { }
  }
}

main().catch((err) => {
  console.error('FONT SELECTOR SUITE: FAIL', err);
  process.exit(1);
});
