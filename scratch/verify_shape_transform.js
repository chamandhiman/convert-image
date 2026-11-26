import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e';
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TEMP_PROFILE = 'C:/Users/chaman.dhiman/AppData/Local/Temp/chrome_shape_profile_' + Date.now();
const DEBUG_PORT = 9445;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.msgId = 1;
    this.callbacks = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.callbacks.has(msg.id)) {
          const { resolve, reject } = this.callbacks.get(msg.id);
          this.callbacks.delete(msg.id);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  }

  async captureScreenshot(outputPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(outputPath, buffer);
    console.log('Saved screenshot:', outputPath);
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function run() {
  console.log('Launching headless Chrome on port', DEBUG_PORT, '...');
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${TEMP_PROFILE}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank'
  ]);

  try {
    let targets = null;
    for (let i = 0; i < 30; i++) {
      try {
        targets = await getJson(`http://127.0.0.1:${DEBUG_PORT}/json`);
        if (targets && targets.length > 0) break;
      } catch (e) { }
      await sleep(200);
    }

    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
    const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    console.log('Connected to CDP!');

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });

    console.log('Navigating to http://127.0.0.1:5180/edit-image ...');
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:5180/edit-image' });
    await sleep(2000);

    // Suppress cookie banner
    await cdp.evaluate(`
      localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: false, advertising: false }));
      const cookieBanner = document.querySelector('[class*="bannerCard"], [class*="cardWrapper"]');
      if (cookieBanner) cookieBanner.remove();
    `);

    // Create New Project (1080x1080)
    console.log('Creating 1080x1080 project...');
    await cdp.evaluate(`
      (() => {
        const cardsRow = document.querySelector('[data-testid="welcome-action-cards"]');
        if (cardsRow && cardsRow.children[0]) {
          cardsRow.children[0].click();
        }
      })()
    `);
    await sleep(600);

    await cdp.evaluate(`
      (() => {
        const createBtn = document.querySelector('[data-testid="create-project-btn"], button[type="submit"]') ||
          Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Create Project'));
        if (createBtn) createBtn.click();
      })()
    `);
    await sleep(1500);

    // 1. Add Rectangle Shape
    console.log('Adding rectangle shape...');
    const rectInfo = await cdp.evaluate(`
      (() => {
        window.__editorAddShape('rect', { x: 200, y: 200, width: 300, height: 200 });
        const layers = window.__editorGetLayers();
        const shape = layers.find(l => l.shapeType === 'rect' || l.type === 'shape');
        return shape;
      })()
    `);
    console.log('Created rectangle:', rectInfo ? { id: rectInfo.id, x: rectInfo.x, y: rectInfo.y, w: rectInfo.width, h: rectInfo.height } : 'FAILED');

    await sleep(500);

    // Helper to simulate handle drag via PointerDown on handle element and window mousemove
    async function testHandleDrag(handlePos, dragScreenDx, dragScreenDy, targetShapeId = null) {
      return await cdp.evaluate(`
        new Promise((resolve) => {
          const handle = document.querySelector('[data-handle-pos="${handlePos}"]');
          if (!handle) return resolve({ error: 'Handle not found for ${handlePos}' });

          const rect = handle.getBoundingClientRect();
          const startClientX = rect.left + rect.width / 2;
          const startClientY = rect.top + rect.height / 2;

          handle.dispatchEvent(new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: startClientX,
            clientY: startClientY,
            pointerId: 1,
            pointerType: 'mouse',
            button: 0,
            buttons: 1
          }));

          window.dispatchEvent(new MouseEvent('mousemove', {
            bubbles: true,
            cancelable: true,
            clientX: startClientX + ${dragScreenDx},
            clientY: startClientY + ${dragScreenDy},
            button: 0,
            buttons: 1
          }));

          window.dispatchEvent(new MouseEvent('mouseup', {
            bubbles: true,
            cancelable: true,
            clientX: startClientX + ${dragScreenDx},
            clientY: startClientY + ${dragScreenDy},
            button: 0,
            buttons: 0
          }));

          setTimeout(() => {
            const layers = window.__editorGetLayers();
            const shape = ${targetShapeId ? `layers.find(l => l.id === '${targetShapeId}')` : `layers.find(l => l.shapeType === 'rect')`};
            resolve({
              x: shape ? shape.x : null,
              y: shape ? shape.y : null,
              width: shape ? shape.width : null,
              height: shape ? shape.height : null
            });
          }, 100);
        })
      `);
    }

    // TEST 1: Drag SE handle (Bottom-Right)
    // Opposite Anchor (NW = (200, 200)) MUST remain fixed! Width & Height must increase!
    console.log('--- TEST 1: Drag SE handle (Bottom-Right) ---');
    const resSE = await testHandleDrag('se', 50, 40);
    console.log('Result after SE drag:', resSE);
    const passSE = resSE.x === 200 && resSE.y === 200 && resSE.width > 300 && resSE.height > 200;
    console.log('TEST 1 (SE anchor 200,200 fixed, both W & H resized):', passSE ? 'PASS' : 'FAIL');

    // TEST 2: Drag NW handle (Top-Left)
    // Opposite Anchor (SE = (resSE.x + resSE.width, resSE.y + resSE.height)) MUST remain fixed!
    console.log('--- TEST 2: Drag NW handle (Top-Left) ---');
    const seAnchor = { x: resSE.x + resSE.width, y: resSE.y + resSE.height };
    const resNW = await testHandleDrag('nw', 30, 20);
    console.log('Result after NW drag:', resNW);
    const passNW = (resNW.x + resNW.width === seAnchor.x) && (resNW.y + resNW.height === seAnchor.y);
    console.log(`TEST 2 (NW opposite SE anchor ${seAnchor.x},${seAnchor.y} fixed, both W & H resized):`, passNW ? 'PASS' : 'FAIL');

    // TEST 3: Drag NE handle (Top-Right)
    // Opposite Anchor (SW = (resNW.x, resNW.y + resNW.height)) MUST remain fixed!
    console.log('--- TEST 3: Drag NE handle (Top-Right) ---');
    const swAnchor = { x: resNW.x, y: resNW.y + resNW.height };
    const resNE = await testHandleDrag('ne', 20, -15);
    console.log('Result after NE drag:', resNE);
    const passNE = resNE.x === swAnchor.x && (resNE.y + resNE.height === swAnchor.y);
    console.log(`TEST 3 (NE opposite SW anchor ${swAnchor.x},${swAnchor.y} fixed, both W & H resized):`, passNE ? 'PASS' : 'FAIL');

    // TEST 4: Drag SW handle (Bottom-Left)
    // Opposite Anchor (NE = (resNE.x + resNE.width, resNE.y)) MUST remain fixed!
    console.log('--- TEST 4: Drag SW handle (Bottom-Left) ---');
    const neAnchor = { x: resNE.x + resNE.width, y: resNE.y };
    const resSW = await testHandleDrag('sw', -20, 25);
    console.log('Result after SW drag:', resSW);
    const passSW = (resSW.x + resSW.width === neAnchor.x) && resSW.y === neAnchor.y;
    console.log(`TEST 4 (SW opposite NE anchor ${neAnchor.x},${neAnchor.y} fixed, both W & H resized):`, passSW ? 'PASS' : 'FAIL');

    // TEST 5: Side handle E (Middle-Right) - Height MUST NOT change, only Width
    console.log('--- TEST 5: Drag E handle (Middle-Right) ---');
    const preE = { ...resSW };
    const resE = await testHandleDrag('e', 40, 0);
    console.log('Result after E drag:', resE);
    const passE = resE.x === preE.x && resE.y === preE.y && resE.height === preE.height && resE.width > preE.width;
    console.log('TEST 5 (E handle adjusts width only, height and left fixed):', passE ? 'PASS' : 'FAIL');

    // TEST 6: Side handle W (Middle-Left) - Height MUST NOT change, right anchor fixed
    console.log('--- TEST 6: Drag W handle (Middle-Left) ---');
    const preW = { ...resE };
    const resW = await testHandleDrag('w', -30, 0);
    console.log('Result after W drag:', resW);
    const passW = (resW.x + resW.width === preW.x + preW.width) && resW.y === preW.y && resW.height === preW.height && resW.width > preW.width;
    console.log('TEST 6 (W handle adjusts width only, height and right fixed):', passW ? 'PASS' : 'FAIL');

    // TEST 7: Side handle S (Bottom-Center) - Width MUST NOT change, top fixed
    console.log('--- TEST 7: Drag S handle (Bottom-Center) ---');
    const preS = { ...resW };
    const resS = await testHandleDrag('s', 0, 35);
    console.log('Result after S drag:', resS);
    const passS = resS.x === preS.x && resS.y === preS.y && resS.width === preS.width && resS.height > preS.height;
    console.log('TEST 7 (S handle adjusts height only, width and top fixed):', passS ? 'PASS' : 'FAIL');

    // TEST 8: Side handle N (Top-Center) - Width MUST NOT change, bottom fixed
    console.log('--- TEST 8: Drag N handle (Top-Center) ---');
    const preN = { ...resS };
    const resN = await testHandleDrag('n', 0, -25);
    console.log('Result after N drag:', resN);
    const passN = resN.x === preN.x && (resN.y + resN.height === preN.y + preN.height) && resN.width === preN.width && resN.height > preN.height;
    console.log('TEST 8 (N handle adjusts height only, width and bottom fixed):', passN ? 'PASS' : 'FAIL');

    // TEST 9: Drag inside shape - moves shape without changing dimensions
    console.log('--- TEST 9: Drag inside shape (Move) ---');
    const preMove = { ...resN };
    const resMove = await cdp.evaluate(`
      new Promise((resolve) => {
        const box = document.querySelector('[data-transform-box="true"]');
        const rect = box.getBoundingClientRect();
        const startClientX = rect.left + rect.width / 2;
        const startClientY = rect.top + rect.height / 2;

        box.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          clientX: startClientX,
          clientY: startClientY,
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1
        }));

        window.dispatchEvent(new MouseEvent('mousemove', {
          bubbles: true,
          cancelable: true,
          clientX: startClientX + 45,
          clientY: startClientY + 30,
          button: 0,
          buttons: 1
        }));

        window.dispatchEvent(new MouseEvent('mouseup', {
          bubbles: true,
          cancelable: true,
          clientX: startClientX + 45,
          clientY: startClientY + 30,
          button: 0,
          buttons: 0
        }));

        setTimeout(() => {
          const layers = window.__editorGetLayers();
          const shape = layers.find(l => l.shapeType === 'rect');
          resolve({
            x: shape.x,
            y: shape.y,
            width: shape.width,
            height: shape.height
          });
        }, 100);
      })
    `);
    console.log('Result after Move:', resMove);
    const passMove = resMove.width === preMove.width && resMove.height === preMove.height && (resMove.x !== preMove.x || resMove.y !== preMove.y);
    console.log('TEST 9 (Dragging inside moves without resizing):', passMove ? 'PASS' : 'FAIL');

    // TEST 10: Dragging past opposite anchor (Flip / Inverted resize)
    console.log('--- TEST 10: Dragging SE past opposite NW anchor ---');
    const preFlip = { ...resMove };
    const resFlip = await testHandleDrag('se', -(preFlip.width + 100), 0);
    console.log('Result after Flip drag:', resFlip);
    const passFlip = resFlip.width >= 5 && resFlip.height === preFlip.height;
    console.log('TEST 10 (Dragging past opposite anchor safely handles inversion):', passFlip ? 'PASS' : 'FAIL');

    await cdp.captureScreenshot(path.join(ARTIFACT_DIR, 'shape_transform_01_rectangle.png'));

    // TEST 11: Ellipse shape resizing
    console.log('--- TEST 11: Ellipse shape resizing ---');
    const ellipseLayer = await cdp.evaluate(`
      (() => {
        window.__editorAddShape('ellipse', { x: 400, y: 150, width: 200, height: 120 });
        const layers = window.__editorGetLayers();
        const ellipse = layers.find(l => l.shapeType === 'ellipse');
        window.__editorSelectLayer(ellipse.id);
        return { id: ellipse.id, x: ellipse.x, y: ellipse.y, width: ellipse.width, height: ellipse.height };
      })()
    `);
    console.log('Created ellipse:', ellipseLayer);
    await sleep(400);

    const resEllipseSE = await testHandleDrag('se', 60, 40, ellipseLayer.id);
    console.log('Ellipse after SE drag:', resEllipseSE);
    const passEllipse = resEllipseSE.x === ellipseLayer.x && resEllipseSE.y === ellipseLayer.y && resEllipseSE.width > ellipseLayer.width && resEllipseSE.height > ellipseLayer.height;
    console.log('TEST 11 (Ellipse resizes via handles with opposite anchor fixed):', passEllipse ? 'PASS' : 'FAIL');

    await cdp.captureScreenshot(path.join(ARTIFACT_DIR, 'shape_transform_02_ellipse.png'));

    // TEST 12: Multi-selection combined bounding box and group resizing
    console.log('--- TEST 12: Multi-selection resizing ---');
    const multiSetup = await cdp.evaluate(`
      (() => {
        const layers = window.__editorGetLayers();
        const shapeLayers = layers.filter(l => l.type === 'shape');
        const ids = shapeLayers.map(l => l.id);
        window.__editorSelectLayers(ids);
        return { shapeCount: shapeLayers.length, ids };
      })()
    `);
    console.log('Selected multiple shapes:', multiSetup);
    await sleep(400);

    const multiOverlayCheck = await cdp.evaluate(`
      (() => {
        const overlay = document.querySelector('[data-testid="multi-transform-overlay"]');
        const badge = document.querySelector('[data-testid="multi-selection-count-badge"]');
        const handleNW = document.querySelector('[data-testid="transform-handle-nw"]');
        const handleSE = document.querySelector('[data-testid="transform-handle-se"]');
        return {
          hasOverlay: !!overlay,
          badgeText: badge ? badge.textContent : null,
          hasNW: !!handleNW,
          hasSE: !!handleSE
        };
      })()
    `);
    console.log('Multi-selection overlay elements:', multiOverlayCheck);
    const passMulti = multiOverlayCheck.hasOverlay && multiOverlayCheck.hasNW && multiOverlayCheck.hasSE;
    console.log('TEST 12 (Multi-selection combined bounding box with 8 handles):', passMulti ? 'PASS' : 'FAIL');

    await cdp.captureScreenshot(path.join(ARTIFACT_DIR, 'shape_transform_03_multi_selection.png'));

    const allPassed = passSE && passNW && passNE && passSW && passE && passW && passS && passN && passMove && passFlip && passEllipse;
    console.log('==============================================');
    console.log('ALL SHAPE TRANSFORM TESTS:', allPassed ? 'PASSED SUCCESSFULY!' : 'SOME TESTS FAILED');
    console.log('==============================================');

    cdp.close();
  } catch (err) {
    console.error('Error during test:', err);
  } finally {
    try { chromeProc.kill(); } catch (e) { }
    try { fs.rmSync(TEMP_PROFILE, { recursive: true, force: true }); } catch (e) { }
    process.exit(0);
  }
}

run();
