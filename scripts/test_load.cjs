const { spawn } = require('child_process');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const proc = spawn(edgePath, ['--headless=new', '--remote-debugging-port=9585', 'about:blank']);

async function run() {
  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 200));
    try {
      const list = await fetch('http://127.0.0.1:9585/json/list').then(r => r.json());
      if (list && list[0] && list[0].webSocketDebuggerUrl) {
        wsUrl = list[0].webSocketDebuggerUrl;
        break;
      }
    } catch (e) {}
  }
  if (!wsUrl) throw new Error('No CDP');
  const ws = new (typeof WebSocket !== 'undefined' ? WebSocket : globalThis.WebSocket)(wsUrl);
  await new Promise(r => { ws.onopen = r; });

  let id = 1;
  function send(m, p={}) {
    return new Promise(res => {
      const my = id++;
      const h = (e) => {
        const r = JSON.parse(e.data);
        if (r.id === my) {
          ws.removeEventListener('message', h);
          res(r.result);
        }
      };
      ws.addEventListener('message', h);
      ws.send(JSON.stringify({ id: my, method: m, params: p }));
    });
  }

  await send('Page.navigate', { url: 'http://localhost:5173/edit-image' });
  await new Promise(r => setTimeout(r, 3000));
  const res = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({
      url: window.location.href,
      title: document.title,
      htmlSnippet: document.body.innerHTML.slice(0, 500),
      stage: Boolean(document.querySelector('[data-canvas-stage]')),
      presets: Boolean(document.querySelector('[data-testid="preset-card-ig-post"]')),
      welcomeCard: Boolean(document.querySelector('[data-testid="welcome-card-new-project"]')),
      newProjectBtn: Boolean(document.querySelector('[data-testid="welcome-card-new-project"], button')),
      helpers: Boolean(window.__editorAddShape)
    })`
  });
  console.log('PAGE STATE:', JSON.stringify(res.result.value, null, 2));
  ws.close();
  proc.kill();
}
run().catch(e => { console.error(e); proc.kill(); });
