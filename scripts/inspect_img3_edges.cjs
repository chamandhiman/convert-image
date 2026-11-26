const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9274;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-inspect-img3-' + Date.now());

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

  const result = await call('Runtime.evaluate', {
    expression: `
      (() => {
        const img = document.querySelector('img[src="/img3"]');
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Let's find regions that have text or icons
        // By detecting edges (gradient magnitude)
        const W = c.width;
        const H = c.height;
        const data = ctx.getImageData(0, 0, W, H).data;
        const edges = [];
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const idx = (y * W + x) * 4;
            const idxRight = (y * W + (x + 1)) * 4;
            const idxDown = ((y + 1) * W + x) * 4;
            const diff = Math.abs(data[idx] - data[idxRight]) + Math.abs(data[idx] - data[idxDown]);
            if (diff > 50) {
              edges.push({ x, y });
            }
          }
        }

        // Bounding box of all edges
        const minX = Math.min(...edges.map(e => e.x));
        const maxX = Math.max(...edges.map(e => e.x));
        const minY = Math.min(...edges.map(e => e.y));
        const maxY = Math.max(...edges.map(e => e.y));

        return {
          width: W,
          height: H,
          edgeCount: edges.length,
          edgeBounds: { minX, maxX, minY, maxY }
        };
      })()
    `,
    returnByValue: true,
  });

  console.log('Result:', JSON.stringify(result.result?.value, null, 2));
  edge.kill();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

