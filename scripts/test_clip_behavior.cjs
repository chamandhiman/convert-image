const { spawn } = require('child_process');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const tmpProfile = 'C:\\Temp\\edge-test-clip-' + Date.now();
const PORT = 9590;

const edge = spawn(edgePath, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--guest',
  `--user-data-dir=${tmpProfile}`,
  'about:blank'
]);

setTimeout(async () => {
  try {
    const listRes = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    const targets = await listRes.json();
    const wsUrl = targets[0].webSocketDebuggerUrl;
    const ws = new globalThis.WebSocket(wsUrl);
    await new Promise(r => ws.onopen = r);

    let id = 1;
    function send(method, params = {}) {
      return new Promise((resolve) => {
        const mid = id++;
        const h = (evt) => {
          const res = JSON.parse(evt.data);
          if (res.id === mid) {
            ws.removeEventListener('message', h);
            resolve(res.result);
          }
        };
        ws.addEventListener('message', h);
        ws.send(JSON.stringify({ id: mid, method, params }));
      });
    }

    await send('Runtime.enable');
    const testHtml = `
      <!DOCTYPE html>
      <html>
      <body style='margin:0; padding:0; background:#eee;'>
        <!-- Variation A: SVG with width: 0, height: 0 -->
        <svg style='position:absolute; width:0; height:0;'>
          <defs>
            <clipPath id='clipA' clipPathUnits='userSpaceOnUse'>
              <rect x='0' y='0' width='100' height='100' />
            </clipPath>
          </defs>
        </svg>

        <!-- Variation B: SVG with visible size -->
        <svg style='position:absolute; width:500px; height:500px; pointer-events:none;'>
          <defs>
            <clipPath id='clipB' clipPathUnits='userSpaceOnUse'>
              <rect x='0' y='0' width='100' height='100' />
            </clipPath>
          </defs>
        </svg>

        <div id='boxA' style='position:absolute; left:50px; top:50px; width:150px; height:150px; background:red; clip-path:url(#clipA);'></div>
        <div id='boxB' style='position:absolute; left:250px; top:50px; width:150px; height:150px; background:green; clip-path:url(#clipB);'></div>
      </body>
      </html>
    `;

    await send('Page.navigate', { url: 'data:text/html;charset=utf-8,' + encodeURIComponent(testHtml) });
    await new Promise(r => setTimeout(r, 1000));

    const evalRes = await send('Runtime.evaluate', {
      expression: `
        (function() {
          const elA = document.elementFromPoint(70, 70);
          const elB = document.elementFromPoint(270, 70);
          return {
            hitA: elA ? elA.id : null,
            hitB: elB ? elB.id : null,
          };
        })()
      `,
      returnByValue: true
    });
    console.log('Result:', evalRes.result.value);
    edge.kill();
  } catch (e) {
    console.error(e);
    edge.kill();
  }
}, 1500);

