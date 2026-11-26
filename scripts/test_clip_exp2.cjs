const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9592;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-exp2-' + Date.now());

const htmlContent = `<!DOCTYPE html>
<html>
<head>
<style>
  body { margin: 0; background: #ffffff; }
  .box { width: 200px; height: 200px; position: absolute; left: 100px; top: 100px; }
  .c1 { clip-path: url(#c1); }
  .c2 { clip-path: url(#c2); }
  .c3 { clip-path: url(#c3); }
  .c4 { clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%); }
</style>
</head>
<body>
  <!-- Var 1: Direct rect with translate and rotate -->
  <svg style="position: absolute; width: 0; height: 0; pointer-events: none;">
    <defs>
      <clipPath id="c1" clipPathUnits="userSpaceOnUse">
        <rect x="0" y="0" width="150" height="150" rx="20" ry="20" transform="translate(20, 20) rotate(15, 75, 75)" />
      </clipPath>
    </defs>
  </svg>

  <!-- Var 2: Direct path with rounded rect path and transform -->
  <svg style="position: absolute; width: 0; height: 0; pointer-events: none;">
    <defs>
      <clipPath id="c2" clipPathUnits="userSpaceOnUse">
        <path d="M 24 0 L 276 0 Q 300 0 300 24 L 300 226 Q 300 250 276 250 L 24 250 Q 0 250 0 226 L 0 24 Q 0 0 24 0 Z" transform="translate(-50, -20) rotate(0, 150, 125)" />
      </clipPath>
    </defs>
  </svg>

  <!-- Var 3: Direct circle with transform -->
  <svg style="position: absolute; width: 0; height: 0; pointer-events: none;">
    <defs>
      <clipPath id="c3" clipPathUnits="userSpaceOnUse">
        <circle cx="75" cy="75" r="60" transform="translate(10, 10)" />
      </clipPath>
    </defs>
  </svg>

  <!-- Var 4: Direct polygon with transform -->
  <svg style="position: absolute; width: 0; height: 0; pointer-events: none;">
    <defs>
      <clipPath id="c4" clipPathUnits="userSpaceOnUse">
        <polygon points="75,0 150,150 0,150" transform="translate(20, 20) rotate(10, 75, 75)" />
      </clipPath>
    </defs>
  </svg>

  <div class="box c1" style="background: red; left: 20px;">C1</div>
  <div class="box c2" style="background: green; left: 180px;">C2</div>
  <div class="box c3" style="background: blue; left: 340px;">C3</div>
  <div class="box c4" style="background: purple; left: 500px;">C4</div>
</body>
</html>`;

const htmlPath = path.join(__dirname, 'test_clip_exp2.html');
fs.writeFileSync(htmlPath, htmlContent);

async function main() {
  const edgeProcess = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--guest',
    `--user-data-dir=${tmpProfile}`,
    'about:blank',
  ]);

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((t) => t.type === 'page') || targets[0];
        if (page && page.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      }
    } catch (e) {}
  }

  const WSClient = typeof WebSocket !== 'undefined' ? WebSocket : globalThis.WebSocket;
  const ws = new WSClient(wsUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });

  let msgId = 1;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      const handler = (evt) => {
        const res = JSON.parse(evt.data.toString());
        if (res.id === id) {
          ws.removeEventListener('message', handler);
          if (res.error) reject(res.error);
          else resolve(res.result);
        }
      };
      ws.addEventListener('message', handler);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Page.enable');
  await send('Page.navigate', { url: 'file:///' + htmlPath.replace(/\\/g, '/') });
  await sleep(500);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/test_exp2.png', Buffer.from(shot.data, 'base64'));

  ws.close();
  edgeProcess.kill('SIGKILL');
  console.log('Saved test_exp2.png');
}

main();
