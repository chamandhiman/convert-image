const { spawn } = require('child_process');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const proc = spawn(edgePath, ['--headless=new', '--remote-debugging-port=9588', 'about:blank']);

async function main() {
  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 200));
      try {
        const list = await fetch('http://127.0.0.1:9588/json/list').then(r => r.json());
        if (list && list[0] && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          break;
        }
      } catch (e) { }
    }
    if (!wsUrl) throw new Error('Cannot connect to CDP');

    const ws = new (typeof WebSocket !== 'undefined' ? WebSocket : globalThis.WebSocket)(wsUrl);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = rej;
    });

    let id = 1;
    function send(method, params = {}) {
      return new Promise(res => {
        const myId = id++;
        const h = (e) => {
          const m = JSON.parse(e.data);
          if (m.id === myId) { ws.removeEventListener('message', h); res(m.result); }
        };
        ws.addEventListener('message', h);
        ws.send(JSON.stringify({ id: myId, method, params }));
      });
    }
    await send('Page.navigate', { url: 'http://localhost:5173/edit-image' });
    await new Promise(r => setTimeout(r, 2000));
    await send('Runtime.evaluate', {
      expression: `
      const c = document.querySelector('[data-testid="preset-card-ig-post"]');
      c?.click();
      setTimeout(() => document.querySelector('[data-testid="new-project-submit-btn"]')?.click(), 300);
    ` });
    await new Promise(r => setTimeout(r, 1500));
    await send('Runtime.evaluate', {
      expression: `
      window.__editorAddShape('triangle', { x: 200, y: 150, width: 240, height: 200 });
      window.__editorSetTool('pen');
    ` });
    await new Promise(r => setTimeout(r, 500));
    const info = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const stage = document.querySelector('[data-canvas-stage="true"]');
        const rect = stage ? stage.getBoundingClientRect() : null;
        const anchors = Array.from(document.querySelectorAll('[data-testid^="anchor-node-"]')).map((a, i) => {
          const r = a.getBoundingClientRect();
          return {
            i,
            x: a.getAttribute('x'),
            y: a.getAttribute('y'),
            clientRel: {
              x: r.left - (rect ? rect.left : 0) + r.width / 2,
              y: r.top - (rect ? rect.top : 0) + r.height / 2,
            }
          };
        });
        const overlay = document.querySelector('[data-testid="vector-path-overlay"]');
        const outline = document.querySelector('[data-testid="shape-outline-path"]');
        const l = window.__editorGetLayers ? window.__editorGetLayers().find(x => x.type === 'shape') : null;
        return {
          stageRect: rect ? { width: rect.width, height: rect.height, left: rect.left, top: rect.top } : null,
          anchors,
          outlineD: outline ? outline.getAttribute('d') : null,
          layer: l,
        };
      })()`
    });
    console.log('DEBUG INFO:', JSON.stringify(info.result.value, null, 2));
    ws.close();
    proc.kill();
  } catch (e) {
    console.error(e);
    proc.kill();
  }
}
main();
