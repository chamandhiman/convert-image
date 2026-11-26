const http = require('http');
const fs = require('fs');

const f1 = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795682649511_f2763f29.png';
const f2 = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795682811539_cb06bdb3.png';
const f3 = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795686579132_9f429371.png';

const server = http.createServer((req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`
      <!DOCTYPE html>
      <html>
      <head><title>Image Compare</title><style>body{background:#222;color:#fff;font-family:sans-serif;} div{margin:20px;padding:10px;border:1px solid #555;} img{display:block;max-width:100%;margin-top:10px;background:#fff;}</style></head>
      <body>
        <div><h3>Image 1: f2763f29 (Prompt 10)</h3><img src="/img1" /></div>
        <div><h3>Image 2: cb06bdb3</h3><img src="/img2" /></div>
        <div><h3>Image 3: 9f429371 (Current Upload)</h3><img src="/img3" /></div>
      </body>
      </html>
    `);
  } else if (req.url === '/img1') {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    fs.createReadStream(f1).pipe(res);
  } else if (req.url === '/img2') {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    fs.createReadStream(f2).pipe(res);
  } else if (req.url === '/img3') {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    fs.createReadStream(f3).pipe(res);
  } else {
    res.writeHead(404);
    res.end();
  }
});

server.listen(8765, '127.0.0.1', () => {
  console.log('Server listening on http://127.0.0.1:8765');
});
