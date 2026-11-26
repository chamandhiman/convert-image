const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9278;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-noncheck-' + Date.now());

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

  const content = await call('Runtime.evaluate', {
    expression: `
      (() => {
        const img = document.querySelector('img[src="/img3"]');
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const W = c.width;
        const H = c.height;
        const data = ctx.getImageData(0, 0, W, H).data;

        // The checkerboard alternates between two colors:
        // White/near-white (#ffffff) and light gray (#e5e7eb or #cccccc)
        // Or dark gray (#444444) around it
        // Let's find any pixels that are NOT dark gray (#20-#50) AND NOT near-white (#e0-#ff)
        const interestingPixels = [];
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const idx = (y * W + x) * 4;
            const r = data[idx];
            const g = data[idx+1];
            const b = data[idx+2];
            const avg = (r + g + b) / 3;
            // Not background (#20 - #55), not checkerboard light (#c0 - #ff), not checkerboard dark (#80 - #bf)?
            // Or black text (avg < 30)?
            // Or colored pixels (saturation > 20)?
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC - minC;
            if (sat > 25 || (avg < 50 && (x > 50 && x < W - 50 && y > 20 && y < H - 20))) {
              interestingPixels.push({ x, y, r, g, b, sat, avg });
            }
          }
        }

        // Bounding box of interesting pixels
        if (interestingPixels.length === 0) {
          return { count: 0 };
        }

        const minX = Math.min(...interestingPixels.map(p => p.x));
        const maxX = Math.max(...interestingPixels.map(p => p.x));
        const minY = Math.min(...interestingPixels.map(p => p.y));
        const maxY = Math.max(...interestingPixels.map(p => p.y));

        return {
          count: interestingPixels.length,
          bounds: { minX, maxX, minY, maxY },
          sample: interestingPixels.slice(0, 10),
          saturatedSample: interestingPixels.filter(p => p.sat > 30).slice(0, 10),
        };
      })()
    `,
    returnByValue: true,
  });

  console.log('Content:', JSON.stringify(content.result?.value, null, 2));
  edge.kill();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

