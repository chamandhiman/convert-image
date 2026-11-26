const { spawn } = require('child_process');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9524;
const previewUrl = 'http://127.0.0.1:4173/edit-image';

(async () => {
  const edge = spawn(edgePath, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    '--disable-gpu',
    '--user-data-dir=C:\\Temp\\edge-debug-events-2',
    previewUrl
  ]);

  await new Promise(r => setTimeout(r, 2000));
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  const list = await res.json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);

  let id = 1;
  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === curId) {
        ws.removeEventListener('message', handler);
        resolve(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await new Promise(r => setTimeout(r, 2000));

  // Dismiss cookie banner and click preset
  const info = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        localStorage.setItem('webtoolocean_cookie_consent', JSON.stringify({ necessary: true, analytics: true, marketing: true, timestamp: Date.now() }));
      } catch {}
      const acceptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Accept All'));
      if (acceptBtn) acceptBtn.click();
      const card = document.querySelector('[data-testid="preset-card-ig-post"]');
      if (card) card.click();
      return true;
    })()`,
    returnByValue: true
  });

  await new Promise(r => setTimeout(r, 2500));

  const vpInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const vp = document.querySelector('[data-testid="canvas-viewport"]');
      const stage = document.querySelector('[data-canvas-stage="true"]');
      return {
        viewport: vp ? vp.getBoundingClientRect() : null,
        stage: stage ? stage.getBoundingClientRect() : null
      };
    })()`,
    returnByValue: true
  });
  console.log('Geometry with 1440x900:', vpInfo.result?.value);

  ws.close();
  edge.kill();
})();
