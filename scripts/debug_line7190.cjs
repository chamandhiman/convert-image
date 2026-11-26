const { execSync } = require('child_process');
const fs = require('fs');

const rawBase = execSync('git show fd9655a:src/pages/EditImagePage/EditImagePage.jsx', { encoding: 'utf8' });
let content = rawBase.replace(/\r\n/g, '\n');
const lines = content.split('\n');

for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('exportCanvas.toBlob')) {
    console.log(`Line ${i+1}:`);
    console.log(lines.slice(Math.max(0, i - 12), i + 3).join('\n'));
  }
}

