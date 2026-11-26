const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const { spawn } = require('child_process');

(async () => {
  const edge = spawn(edgePath, [
    '--headless=new',
    '--remote-debugging-port=9525',
    '--disable-gpu',
    '--user-data-dir=C:\\Temp\\edge-test-click',
    'http://127.0.0.1:4173/edit-image'
  ]);

  await new Promise(r => setTimeout(r, 2000));
  const res = await fetch('http://127.0.0.1:9525/json/list');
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 2000));

  // Click preset
  await send('Runtime.evaluate', {
    expression: `(() => {
      const card = document.querySelector('[data-testid="preset-card-ig-post"]');
      if (card) card.click();
    })()`
  });
  await new Promise(r => setTimeout(r, 2000));

  // Set hand tool
  await send('Runtime.evaluate', { expression: `window.__editorSetTool('hand')` });
  await new Promise(r => setTimeout(r, 400));

  // Add event log on window
  await send('Runtime.evaluate', {
    expression: `(() => {
      window.__log = [];
      window.addEventListener('pointerdown', e => window.__log.push({ type: 'pointerdown', target: e.target.tagName + '.' + e.target.className, x: e.clientX, y: e.clientY }));
      window.addEventListener('mousedown', e => window.__log.push({ type: 'mousedown', target: e.target.tagName + '.' + e.target.className, x: e.clientX, y: e.clientY }));
    })()`
  });

  // Check what element is at 500, 400
  const elInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.elementFromPoint(500, 400);
      return { tag: el?.tagName, className: el?.className, id: el?.id, text: el?.textContent?.slice(0, 30) };
    })()`,
    returnByValue: true
  });
  console.log('Element at 500, 400:', elInfo.result?.value);

  // Send click at 500, 400
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 500, y: 400, button: 'left', buttons: 1, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 580, y: 460, button: 'left', buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 580, y: 460, button: 'left', buttons: 0, clickCount: 1 });

  const logs = await send('Runtime.evaluate', { expression: `window.__log`, returnByValue: true });
  console.log('Recorded clicks:', logs.result?.value);

  const stageTransform = await send('Runtime.evaluate', { expression: `document.querySelector('[data-canvas-stage="true"]')?.style.transform`, returnByValue: true });
  console.log('Stage transform after 500,400 drag:', stageTransform.result?.value);

  ws.close();
  edge.kill();
})();

