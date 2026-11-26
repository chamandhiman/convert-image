const fs = require('fs');
const http = require('http');

const f1 = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795682649511_f2763f29.png';
const f2 = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795682811539_cb06bdb3.png';
const f3 = 'C:/Users/chaman.dhiman/.gemini/antigravity/brain/d3f36d29-6193-4d9f-9b49-bfc11ad62f9e/.user_uploaded/media_1795686579132_9f429371.png';

console.log('f1 exists:', fs.existsSync(f1));
console.log('f2 exists:', fs.existsSync(f2));
console.log('f3 exists:', fs.existsSync(f3));

