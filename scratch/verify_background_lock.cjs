const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9788;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-bg-lock-' + Date.now());
fs.mkdirSync(tmpProfile, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--remote-debugging-address=127.0.0.1',
    '--window-size=1280,840',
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
  async function clickSelector(selector) {
    const ok = await evalExpr(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.click();
      return true;
    })()`);
    if (!ok) throw new Error('Selector not found: ' + selector);
  }
  async function clickButtonText(regexStr) {
    const ok = await evalExpr(`(() => {
      const re = new RegExp(${JSON.stringify(regexStr)}, 'i');
      const btn = Array.from(document.querySelectorAll('button')).find(b => re.test(b.textContent || ''));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    if (!ok) throw new Error('Button not found matching: ' + regexStr);
  }

  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        const t = list.find((x) => x.type === 'page');
        if (t?.webSocketDebuggerUrl) { wsUrl = t.webSocketDebuggerUrl; break; }
      } catch {}
      await sleep(200);
    }
    if (!wsUrl) throw new Error('Edge CDP not ready');
    ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };

    await send('Page.enable');
    await send('DOM.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: PREVIEW_URL });
    for (let i = 0; i < 30; i++) {
      const ready = await evalExpr(`Boolean(document.querySelector('input[type="file"]'))`);
      if (ready) break;
      await sleep(250);
    }
    await sleep(400);

    async function createBlankDoc(bgMode) {
      // Open New Blank Canvas modal from Start screen or File menu
      const hasStartBtn = await evalExpr(`Boolean(Array.from(document.querySelectorAll('button')).find(b => /Create New/i.test(b.textContent || '')))`);
      if (hasStartBtn) {
        await clickButtonText('^Create New$|Create New Canvas|New Project');
      } else {
        await clickButtonText('^File$');
        await sleep(150);
        await clickButtonText('^New\\b|New Project|New Blank');
      }
      await sleep(250);

      if (bgMode === 'transparent' || bgMode === 'custom') {
        await evalExpr(`(() => {
          const target = ${JSON.stringify(bgMode)};
          const sel = Array.from(document.querySelectorAll('select')).find(s =>
            Array.from(s.options).some(o => new RegExp(target, 'i').test(o.value + ' ' + o.text))
          );
          if (sel) {
            const opt = Array.from(sel.options).find(o => new RegExp(target, 'i').test(o.value + ' ' + o.text));
            sel.value = opt.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
          }
          const el = Array.from(document.querySelectorAll('button, label, [role="radio"], [role="button"]')).find(e =>
            new RegExp(target, 'i').test(e.textContent || '')
          );
          if (el) { el.click(); return true; }
          return false;
        })()`);
      }
      await sleep(100);
      await clickButtonText('Create Project|Create Canvas');
      await sleep(500);

      const bgState = await evalExpr(`(() => {
        const rows = Array.from(document.querySelectorAll('[data-layer-locked]'));
        const row = rows[0] || null;
        return {
          rowCount: rows.length,
          bgLocked: row ? row.getAttribute('data-layer-locked') : null,
          text: row ? row.textContent.trim().slice(0, 40) : '',
        };
      })()`);
      return bgState;
    }

    // 1. White document
    const whiteState = await createBlankDoc('white');
    console.log('1. White document Background state:', JSON.stringify(whiteState));
    if (whiteState.bgLocked !== 'true') throw new Error('White doc Background not locked!');

    // 2. Transparent document
    const transState = await createBlankDoc('transparent');
    console.log('2. Transparent document Background state:', JSON.stringify(transState));
    if (transState.bgLocked !== 'true') throw new Error('Transparent doc Background not locked!');

    // 3. Custom color document
    const customState = await createBlankDoc('custom');
    console.log('3. Custom color document Background state:', JSON.stringify(customState));
    if (customState.bgLocked !== 'true') throw new Error('Custom color doc Background not locked!');

    // 4. Try deleting locked Background via Delete key or Layer menu -> protected
    await evalExpr(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    })()`);
    await sleep(250);
    const afterDeleteAttempt = await evalExpr(`document.querySelectorAll('[data-layer-locked]').length`);
    const hasTransformHandlesWhileLocked = await evalExpr(`Boolean(document.querySelector('[data-testid="transform-box"]'))`);
    console.log('4. Protection while locked:', JSON.stringify({ layerCountStill1: afterDeleteAttempt === 1, hasTransformHandlesWhileLocked }));
    if (afterDeleteAttempt !== 1 || hasTransformHandlesWhileLocked) {
      throw new Error('Locked Background was not protected!');
    }

    // 5. Unlock Background manually via its lock toggle button -> editable & re-lockable
    await evalExpr(`(() => {
      const btn = document.querySelector('[data-layer-locked="true"] button[title*="Unlock"]');
      if (!btn) throw new Error('Unlock button not found');
      btn.click();
    })()`);
    await sleep(250);
    const unlockedState = await evalExpr(`document.querySelector('[data-layer-locked]')?.getAttribute('data-layer-locked')`);
    // Re-lock it
    await evalExpr(`(() => {
      const btn = document.querySelector('[data-layer-locked="false"] button[title*="Lock"]');
      if (!btn) throw new Error('Lock button not found');
      btn.click();
    })()`);
    await sleep(200);
    const relockedState = await evalExpr(`document.querySelector('[data-layer-locked]')?.getAttribute('data-layer-locked')`);
    console.log('5. Manual unlock & re-lock:', JSON.stringify({ unlockedState, relockedState }));
    if (unlockedState !== 'false' || relockedState !== 'true') {
      throw new Error('Manual unlock/re-lock failed');
    }

    // 6. Add new text and shape layers -> must be unlocked
    await clickButtonText('^Layer$');
    await sleep(120);
    await clickButtonText('New Text Layer');
    await sleep(250);
    await clickButtonText('^Layer$');
    await sleep(120);
    await clickButtonText('New Shape Layer');
    await sleep(250);
    const layerLocks = await evalExpr(`Array.from(document.querySelectorAll('[data-layer-locked]')).map(r => ({
      locked: r.getAttribute('data-layer-locked'),
      text: r.textContent?.trim().slice(0, 30)
    }))`);
    console.log('6. Layer lock states after adding Text & Shape:', JSON.stringify(layerLocks));
    const nonBgLocked = layerLocks.filter((l) => !/Background/i.test(l.text) && l.locked === 'true');
    const bgRow = layerLocks.find((l) => /Background/i.test(l.text));
    if (!bgRow || bgRow.locked !== 'true' || nonBgLocked.length > 0) {
      throw new Error('New text/shape layers should be unlocked while Background stays locked');
    }

    // 7. Open an existing image file -> should NOT force-lock imported image layers
    const doc = await send('DOM.getDocument', { depth: -1 });
    const fileInput = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await send('DOM.setFileInputFiles', {
      nodeId: fileInput.nodeId,
      files: ['F:\\REACT\\MINI-PROJECTS\\webtools\\convert-image\\dist\\assets\\sample-bg-original-FkdEqIQ1.jpg'],
    });
    await sleep(1200);
    const openedImgLocked = await evalExpr(`document.querySelector('[data-layer-locked]')?.getAttribute('data-layer-locked')`);
    console.log('7. Opened existing image lock state (should remain false):', openedImgLocked);
    if (openedImgLocked !== 'false') {
      throw new Error('Existing opened image should not be force-locked');
    }

    console.log('BACKGROUND LOCK SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('BACKGROUND LOCK SUITE: FAIL', err);
  process.exit(1);
});

