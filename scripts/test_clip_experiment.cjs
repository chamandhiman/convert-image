const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9590;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-exp-' + Date.now());

const htmlContent = `<!DOCTYPE html>
<html>
<head>
<style>
  body { margin: 0; background: #fff; }
  .box { width: 200px; height: 200px; background: red; position: absolute; left: 100px; top: 100px; }
  .clipped1 { clip-path: url(#clip1); }
  .clipped2 { clip-path: url(#clip2); }
</style>
</head>
<body>
  <!-- svg with 0x0 -->
  <svg style="position: absolute; width: 0; height: 0; pointer-events: none;">
    <defs>
      <clipPath id="clip1" clipPathUnits="userSpaceOnUse">
        <rect x="0" y="0" width="100" height="100" />
      </clipPath>
    </defs>
  </svg>

  <!-- svg with full size -->
  <svg style="position: absolute; left: 0; top: 0; width: 1000px; height: 1000px; pointer-events: none;">
    <defs>
      <clipPath id="clip2" clipPathUnits="userSpaceOnUse">
        <rect x="0" y="0" width="100" height="100" />
      </clipPath>
    </defs>
  </svg>

  <div id="b1" class="box clipped1"></div>
  <div id="b2" class="box clipped2" style="left: 400px;"></div>
</body>
</html>`;

const htmlPath = path.join(__dirname, 'test_clip_exp.html');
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

  await send('Page.navigate', { url: 'file:///' + htmlPath.replace(/\\/g, '/') });
  await sleep(500);

  const res = await send('Runtime.evaluate', {
    expression: `
      (function() {
        const p1 = document.elementFromPoint(150, 150);
        const p1_out = document.elementFromPoint(250, 250);
        const p2 = document.elementFromPoint(450, 150);
        const p2_out = document.elementFromPoint(550, 250);
        return {
          b1_hit: p1?.id,
          b1_out_hit: p1_out?.id,
          b2_hit: p2?.id,
          b2_out_hit: p2_out?.id
        };
      })()
    `,
    returnByValue: true
  });

  console.log('Results:', res.result?.value);
  ws.close();
  edgeProcess.kill('SIGKILL');
}

main();

