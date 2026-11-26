const { execSync } = require('child_process');
const fs = require('fs');

const rawBase = execSync('git show fd9655a:src/pages/EditImagePage/EditImagePage.jsx', { encoding: 'utf8' });
let content = rawBase.replace(/\r\n/g, '\n');

const target = "      i = j;\n    }\n    ctx.restore();\n\n    const originalType = originalFile?.type || 'image/png';\n    const isTransparent = canvasBgOption === 'transparent';\n    let exportType = targetFormat;\n    if (!exportType) {\n      exportType =\n        isTransparent || originalType === 'image/svg+xml' ? 'image/png' : originalType;\n    }\n\n    exportCanvas.toBlob(";

console.log('Includes exact target?', content.includes(target));
console.log('Target length:', target.length);

// Compare slice
const slice = content.slice(content.indexOf('i = j;') - 6, content.indexOf('exportCanvas.toBlob(') + 19);
console.log('Slice matches target?', slice === target);
if (slice !== target) {
  console.log('Target chars:', Array.from(target).map(c => c.charCodeAt(0)).slice(0, 30));
  console.log('Slice chars: ', Array.from(slice).map(c => c.charCodeAt(0)).slice(0, 30));
}

