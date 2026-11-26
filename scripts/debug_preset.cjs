const { spawn } = require('child_process');
const WebSocket = globalThis.WebSocket;

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9599;

async function debug() {
  const p = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--user-data-dir=C:\\Temp\\edge-dbg-' + Date.now(),
    'http://127.0.0.1:4173/edit-image',
  ]);

  await new Promise((r) => setTimeout(r, 3000));
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  const list = await res.json();
  const target = list.find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);

  await new Promise((r) => (ws.onopen = r));

  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = Math.floor(Math.random() * 100000);
      const onMsg = (evt) => {
        const d = JSON.parse(evt.data);
        if (d.id === id) {
          ws.removeEventListener('message', onMsg);
          resolve(d.result);
        }
      };
      ws.addEventListener('message', onMsg);
      ws.send(JSON.stringify({ id, method, params }));
    });

  // Listen to console
  ws.addEventListener('message', (evt) => {
    const d = JSON.parse(evt.data);
    if (d.method === 'Runtime.consoleAPICalled') {
      console.log('[Browser Console]:', d.params.type, d.params.args.map((a) => a.value || a.description).join(' '));
    }
  });

  await send('Runtime.enable');
  await send('Page.enable');

  // Dismiss cookie
  await send('Runtime.evaluate', {
    expression: `(() => {
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
    })()`,
  });

  await new Promise((r) => setTimeout(r, 500));

  // Inspect welcome screen
  const pageHtml = await send('Runtime.evaluate', {
    expression: `location.href + ' | ' + document.body.innerHTML.slice(0, 500)`,
    returnByValue: true,
  });
  console.log('Page HTML:', pageHtml.result.value);

  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid^="preset-card-"]')).map(c => c.getAttribute('data-testid'));
      const startBtn = document.getElementById('start-blank-canvas-btn');
      return { cards, hasStartBtn: Boolean(startBtn) };
    })()`,
    returnByValue: true,
  });

  console.log('Welcome info:', info.result.value);

  // Click ig-post
  const clickRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const ig = document.querySelector('[data-testid="preset-card-ig-post"]');
      if (ig) {
        ig.click();
        return { clicked: true };
      }
      return { clicked: false };
    })()`,
    returnByValue: true,
  });
  console.log('Click result:', clickRes.result.value);

  await new Promise((r) => setTimeout(r, 2000));

  const afterClick = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        hasHooks: Boolean(window.__editorGetLayers),
        layersCount: window.__editorGetLayers ? window.__editorGetLayers().length : null,
        workspaceVisible: Boolean(document.querySelector('[data-testid="stage-canvas-workspace"]')),
      };
    })()`,
    returnByValue: true,
  });
  console.log('After click:', afterClick.result.value);

  ws.close();
  p.kill();
}

debug();
