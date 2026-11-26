const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9272;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-inspect-pixels-' + Date.now());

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

  const pixelData = await call('Runtime.evaluate', {
    expression: `
      (() => {
        const img = document.querySelector('img[src="/img3"]');
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Find what the top bar or header is
        // Let's sample along x at y=5, y=15, y=30, y=50, y=100
        const samplePoints = [];
        for (let x = 0; x < c.width; x += 30) {
          const d = ctx.getImageData(x, 15, 1, 1).data;
          samplePoints.push({ x, y: 15, rgb: [d[0], d[1], d[2]] });
        }

        // Check if there are distinct rectangles or buttons
        // Let's find all rectangles with borders
        return {
          width: c.width,
          height: c.height,
          row15: samplePoints,
        };
      })()
    `,
    returnByValue: true,
  });

  console.log('Pixels:', JSON.stringify(pixelData.result?.value, null, 2));
  edge.kill();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

