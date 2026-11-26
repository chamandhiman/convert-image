const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9282;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-subimg-' + Date.now());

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

  // Load both 03b480ec and 9f429371
  // We can pass data URLs
  const b1 = fs.readFileSync('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795679181937_03b480ec.png');
  const b2 = fs.readFileSync('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795686579132_9f429371.png');

  await call('Page.navigate', { url: 'about:blank' });

  const isSub = await call('Runtime.evaluate', {
    expression: `
      (async () => {
        const loadImg = (base64) => new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.src = 'data:image/png;base64,' + base64;
        });

        const imgBig = await loadImg('${b1.toString('base64')}');
        const imgSmall = await loadImg('${b2.toString('base64')}');

        const cBig = document.createElement('canvas');
        cBig.width = imgBig.naturalWidth;
        cBig.height = imgBig.naturalHeight;
        const ctxBig = cBig.getContext('2d');
        ctxBig.drawImage(imgBig, 0, 0);

        const cSmall = document.createElement('canvas');
        cSmall.width = imgSmall.naturalWidth;
        cSmall.height = imgSmall.naturalHeight;
        const ctxSmall = cSmall.getContext('2d');
        ctxSmall.drawImage(imgSmall, 0, 0);

        // Check if small image is a crop of big image
        // Sample top-left 10x10 of small image
        const sData = ctxSmall.getImageData(0, 0, 10, 10).data;
        let match = null;

        for (let y = 0; y <= cBig.height - cSmall.height; y++) {
          for (let x = 0; x <= cBig.width - cSmall.width; x++) {
            const bData = ctxBig.getImageData(x, y, 10, 10).data;
            let equal = true;
            for (let i = 0; i < sData.length; i += 4) {
              if (Math.abs(sData[i] - bData[i]) > 2 || Math.abs(sData[i+1] - bData[i+1]) > 2 || Math.abs(sData[i+2] - bData[i+2]) > 2) {
                equal = false;
                break;
              }
            }
            if (equal) {
              match = { x, y };
              break;
            }
          }
          if (match) break;
        }

        return {
          bigSize: { w: imgBig.naturalWidth, h: imgBig.naturalHeight },
          smallSize: { w: imgSmall.naturalWidth, h: imgSmall.naturalHeight },
          match,
        };
      })()
    `,
    returnByValue: true,
    awaitPromise: true,
  });

  console.log('Match result:', JSON.stringify(isSub.result?.value, null, 2));
  edge.kill();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

