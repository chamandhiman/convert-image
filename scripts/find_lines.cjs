const fs = require('fs');
const content = fs.readFileSync('src/pages/EditImagePage/EditImagePage.jsx', 'utf8');
const lines = content.split('\n');
console.log('Total lines:', lines.length);
lines.forEach((line, idx) => {
  if (line.includes('const handleGroupSelectedLayers =')) {
    console.log('handleGroupSelectedLayers at line:', idx + 1);
  }
  if (line.includes('const handleUngroupSelected =')) {
    console.log('handleUngroupSelected at line:', idx + 1);
  }
  if (line.includes('clipPathUnits="userSpaceOnUse"')) {
    console.log('clipPathUnits at line:', idx + 1);
  }
  if (line.includes('clipPath: layer.clippingMask')) {
    console.log('clipPath style at line:', idx + 1);
  }
});

