const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9789;
const PREVIEW_URL = 'http://127.0.0.1:5180/edit-image';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-dark-default-' + Date.now());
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
    // Emulate OS light mode to prove OS preference does NOT override Dark default
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });

    // 1. Brand-new user (clean storage, OS light mode) -> Dark Theme
    await send('Page.navigate', { url: PREVIEW_URL });
    await sleep(1600);
    const brandNew = await evalExpr(`({
      attr: document.documentElement.getAttribute('data-editor-theme'),
      stored: localStorage.getItem('image_convert_editor_theme'),
      ver: localStorage.getItem('image_convert_editor_theme_v'),
      headerBg: getComputedStyle(document.querySelector('header')).backgroundColor,
    })`);
    console.log('1. Brand-new user (OS=light):', JSON.stringify(brandNew));
    if (brandNew.attr !== 'dark' || brandNew.stored !== 'dark' || brandNew.ver !== '2') {
      throw new Error('Brand-new user did not default to dark: ' + JSON.stringify(brandNew));
    }

    // 2. Existing user with stale Light Theme preference (no version key) -> migrated to Dark
    await evalExpr(`(() => {
      localStorage.setItem('image_convert_editor_theme', 'light');
      localStorage.removeItem('image_convert_editor_theme_v');
    })()`);
    await send('Page.reload', { ignoreCache: true });
    await sleep(1400);
    const migratedFromLight = await evalExpr(`({
      attr: document.documentElement.getAttribute('data-editor-theme'),
      stored: localStorage.getItem('image_convert_editor_theme'),
      ver: localStorage.getItem('image_convert_editor_theme_v'),
    })`);
    console.log('2. Existing user previously Light:', JSON.stringify(migratedFromLight));
    if (migratedFromLight.attr !== 'dark' || migratedFromLight.stored !== 'dark' || migratedFromLight.ver !== '2') {
      throw new Error('Stale light preference was not migrated to dark: ' + JSON.stringify(migratedFromLight));
    }

    // 3. Existing user previously Dark -> remains Dark
    await evalExpr(`(() => {
      localStorage.setItem('image_convert_editor_theme', 'dark');
      localStorage.removeItem('image_convert_editor_theme_v');
    })()`);
    await send('Page.reload', { ignoreCache: true });
    await sleep(1400);
    const prevDark = await evalExpr(`document.documentElement.getAttribute('data-editor-theme')`);
    console.log('3. Existing user previously Dark:', prevDark);
    if (prevDark !== 'dark') throw new Error('Prev dark failed');

    // 4. Manual toggle to Light Theme -> persists across reload, then toggle back to Dark
    await evalExpr(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => /Light Mode|Switch to Light/i.test(b.getAttribute('title') || b.getAttribute('aria-label') || b.textContent || ''));
      if (!btn) throw new Error('Theme toggle button not found');
      btn.click();
    })()`);
    await sleep(250);
    const afterManualLight = await evalExpr(`({
      attr: document.documentElement.getAttribute('data-editor-theme'),
      stored: localStorage.getItem('image_convert_editor_theme'),
    })`);
    await send('Page.reload', { ignoreCache: true });
    await sleep(1400);
    const afterReloadLight = await evalExpr(`document.documentElement.getAttribute('data-editor-theme')`);
    console.log('4. Manual switch to Light & persist:', JSON.stringify({ afterManualLight, afterReloadLight }));
    if (afterManualLight.attr !== 'light' || afterReloadLight !== 'light') {
      throw new Error('Manual light toggle did not persist');
    }

    // 5. Clear browser storage and reload -> resets to Dark
    await evalExpr(`localStorage.clear()`);
    await send('Page.reload', { ignoreCache: true });
    await sleep(1400);
    const afterClear = await evalExpr(`document.documentElement.getAttribute('data-editor-theme')`);
    console.log('5. Clear storage & reload:', afterClear);
    if (afterClear !== 'dark') throw new Error('Cleared storage did not reset to dark');

    // 6. Mobile viewport check (390x844) -> Dark Theme active
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.reload', { ignoreCache: true });
    await sleep(1400);
    const mobileTheme = await evalExpr(`document.documentElement.getAttribute('data-editor-theme')`);
    console.log('6. Mobile Dark Theme:', mobileTheme);
    if (mobileTheme !== 'dark') throw new Error('Mobile did not load in dark theme');

    console.log('DARK THEME DEFAULT SUITE: PASS');
  } finally {
    try { ws?.close(); } catch {}
    try { edgeProcess.kill(); } catch {}
    try { fs.rmSync(tmpProfile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('DARK THEME DEFAULT SUITE: FAIL', err);
  process.exit(1);
});

