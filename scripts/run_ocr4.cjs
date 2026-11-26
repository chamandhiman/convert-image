const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9284;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-ocr4-' + Date.now());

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

  const ocrRes = await call('Runtime.evaluate', {
    expression: `
      (async () => {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });

        const img = document.querySelector('img[src="/img3"]');
        const scale = 3;
        const c = document.createElement('canvas');
        c.width = img.naturalWidth * scale;
        c.height = img.naturalHeight * scale;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, c.width, c.height);

        // Try several binarization thresholds
        const worker = await Tesseract.createWorker('eng');
        const rawRes = await worker.recognize(c);

        // Also try slicing top half and bottom half
        const cTop = document.createElement('canvas');
        cTop.width = c.width;
        cTop.height = Math.floor(c.height / 2);
        cTop.getContext('2d').drawImage(c, 0, 0);
        const topRes = await worker.recognize(cTop);

        const cBot = document.createElement('canvas');
        cBot.width = c.width;
        cBot.height = Math.floor(c.height / 2);
        cBot.getContext('2d').drawImage(c, 0, -Math.floor(c.height / 2));
        const botRes = await worker.recognize(cBot);

        await worker.terminate();

        return {
          raw: rawRes.data.text,
          top: topRes.data.text,
          bottom: botRes.data.text,
        };
      })()
    `,
    returnByValue: true,
    awaitPromise: true,
  });

  console.log('Result:', JSON.stringify(ocrRes.result?.value, null, 2));
  edge.kill();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

