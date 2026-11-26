const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9280;
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = path.join(process.env.TEMP || 'C:\\Temp', 'edge-scan-' + Date.now());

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

  const map = await call('Runtime.evaluate', {
    expression: `
      (() => {
        const img = document.querySelector('img[src="/img3"]');
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);

        // Print ASCII map with higher resolution: 70 columns x 25 rows
        const cols = 70;
        const rows = 25;
        const colStep = Math.floor(c.width / cols);
        const rowStep = Math.floor(c.height / rows);

        let out = [];
        for (let r = 0; r < rows; r++) {
          let line = '';
          for (let col = 0; col < cols; col++) {
            const x = col * colStep;
            const y = r * rowStep;
            const d = ctx.getImageData(x, y, 1, 1).data;
            const rVal = d[0], gVal = d[1], bVal = d[2];
            // Identify feature
            // If near #444444: 'M' (menu/toolbar)
            // If near #242424 or #252525: '.' (dark canvas/workspace)
            // If light (> 200): 'W' (white canvas or text)
            // If grey (~180): 'G'
            // If dark border (~50): '-'
            const avg = (rVal + gVal + bVal) / 3;
            if (avg > 220) line += 'W';
            else if (avg > 160) line += 'g';
            else if (avg > 100) line += '+';
            else if (avg > 60) line += '=';
            else if (avg > 30) line += '-';
            else line += '.';
          }
          out.push(line);
        }

        return out.join('\\n');
      })()
    `,
    returnByValue: true,
  });

  console.log('=== MAP OF IMG3 ===');
  console.log(map.result?.value);
  console.log('===================');

  edge.kill();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

