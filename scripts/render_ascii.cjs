const fs = require('fs');
const { spawn } = require('child_process');
const path = require('path');

const PORT = 9270;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-ascii-' + Date.now());

async function main() {
  const edge = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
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
  let page = null;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await res.json();
      page = targets.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) break;
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 200));
  }

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));

  let msgId = 1;
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const handler = (evt) => {
        const resp = JSON.parse(evt.data);
        if (resp.id === id) {
          ws.removeEventListener('message', handler);
          if (resp.error) reject(resp.error);
          else resolve(resp.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await call('Page.navigate', { url: 'http://127.0.0.1:8765/' });
  await new Promise((r) => setTimeout(r, 1000));

  const ascii = await call('Runtime.evaluate', {
    expression: `
      (() => {
        const img = document.querySelector('img[src="/img3"]');
        const W = 120;
        const H = 40;
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, W, H);

        const imgData = ctx.getImageData(0, 0, W, H).data;
        const chars = ' .:-=+*#%@';
        let lines = [];
        for (let y = 0; y < H; y++) {
          let line = '';
          for (let x = 0; x < W; x++) {
            const idx = (y * W + x) * 4;
            const r = imgData[idx];
            const g = imgData[idx+1];
            const b = imgData[idx+2];
            const bright = (r + g + b) / 3;
            const charIdx = Math.floor((bright / 256) * chars.length);
            line += chars[charIdx];
          }
          lines.push(line);
        }
        return lines.join('\\n');
      })()
    `,
    returnByValue: true,
  });

  console.log('=== ASCII ART OF IMG3 ===');
  console.log(ascii.result?.value);
  console.log('=========================');

  edge.kill();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

