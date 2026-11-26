const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9268;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-ocr3-' + Date.now());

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

  const detailedOcr = await call('Runtime.evaluate', {
    expression: `
      (async () => {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });

        const worker = await Tesseract.createWorker('eng');
        // Let's preprocess img3: convert to grayscale / threshold so dark theme text is legible
        const img = document.querySelector('img[src="/img3"]');
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const d = imgData.data;
        // Invert dark background so text is black on white
        for (let i = 0; i < d.length; i += 4) {
          const brightness = (d[i] + d[i+1] + d[i+2]) / 3;
          // If light text on dark background:
          const val = brightness > 120 ? 0 : 255;
          d[i] = val;
          d[i+1] = val;
          d[i+2] = val;
        }
        ctx.putImageData(imgData, 0, 0);

        const resInverted = await worker.recognize(c);
        
        // Also get individual words and bounding boxes
        const words = (resInverted.data.words || []).map(w => ({
          text: w.text,
          bbox: w.bbox,
          confidence: w.confidence
        })).filter(w => w.confidence > 40);

        await worker.terminate();

        return {
          rawText: resInverted.data.text,
          words: words,
        };
      })()
    `,
    returnByValue: true,
    awaitPromise: true,
  });

  console.log('Img3 preprocessed OCR:', JSON.stringify(detailedOcr.result?.value, null, 2));
  edge.kill();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

