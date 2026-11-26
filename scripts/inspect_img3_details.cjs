const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9262;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-img-inspect-' + Date.now());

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

  const info = await call('Runtime.evaluate', {
    expression: `
      (async () => {
        const img = document.querySelector('img[src="/img3"]');
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Find vertical sections by looking at rows
        const rows = [];
        for (let y = 0; y < canvas.height; y += 5) {
          const rowData = ctx.getImageData(0, y, canvas.width, 1).data;
          const colors = new Set();
          for (let x = 0; x < canvas.width; x += 10) {
            const r = rowData[x * 4];
            const g = rowData[x * 4 + 1];
            const b = rowData[x * 4 + 2];
            colors.add('#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1));
          }
          rows.push({ y, uniqueColors: colors.size, sample: Array.from(colors).slice(0, 5) });
        }

        // Also check if there is an arrow (red/magenta/pink pixels)
        const pinkPixels = [];
        const allData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let y = 0; y < canvas.height; y++) {
          for (let x = 0; x < canvas.width; x++) {
            const idx = (y * canvas.width + x) * 4;
            const r = allData[idx];
            const g = allData[idx+1];
            const b = allData[idx+2];
            // Pink/magenta: high R, low G, high B (or high R, low G, medium-high B)
            if (r > 180 && g < 80 && b > 100) {
              pinkPixels.push({ x, y, r, g, b });
            }
            // Red: high R, low G, low B
            if (r > 200 && g < 50 && b < 50) {
              pinkPixels.push({ x, y, r, g, b, isRed: true });
            }
          }
        }

        return {
          width: canvas.width,
          height: canvas.height,
          pinkPixelCount: pinkPixels.length,
          pinkBounds: pinkPixels.length > 0 ? {
            minX: Math.min(...pinkPixels.map(p => p.x)),
            maxX: Math.max(...pinkPixels.map(p => p.x)),
            minY: Math.min(...pinkPixels.map(p => p.y)),
            maxY: Math.max(...pinkPixels.map(p => p.y)),
            sample: pinkPixels.slice(0, 5),
          } : null,
          rows: rows.filter((r, idx) => idx % 4 === 0),
        };
      })()
    `,
    returnByValue: true,
    awaitPromise: true,
  });

  console.log('Result:', JSON.stringify(info.result?.value, null, 2));
  edge.kill();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

