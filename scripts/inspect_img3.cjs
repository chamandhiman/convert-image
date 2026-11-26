const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9260;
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
    } catch (e) {
      // wait
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  if (!page) {
    console.error('Failed to get page from Edge');
    edge.kill();
    process.exit(1);
  }

  // Use global WebSocket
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

  // Navigate to serve_compare
  await call('Page.navigate', { url: 'http://127.0.0.1:8765/' });
  await new Promise((r) => setTimeout(r, 1000));

  // Run canvas analysis on img3
  const analysis = await call('Runtime.evaluate', {
    expression: `
      (async () => {
        const img = document.querySelector('img[src="/img3"]');
        if (!img.complete) {
          await new Promise(r => img.onload = r);
        }
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Check text / features by slicing horizontal rows
        // Sample colors
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const colorCounts = {};
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i], g = data[i+1], b = data[i+2], a = data[i+3];
          const hex = '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
          colorCounts[hex] = (colorCounts[hex] || 0) + 1;
        }

        const sorted = Object.entries(colorCounts).sort((a,b) => b[1] - a[1]).slice(0, 15);

        return {
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          topColors: sorted,
        };
      })()
    `,
    returnByValue: true,
    awaitPromise: true,
  });

  console.log('Img3 analysis:', JSON.stringify(analysis.result?.value, null, 2));

  // Also do OCR or read what's in img3!
  // Let's grab some pixel data from bounding boxes or text areas
  edge.kill();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
