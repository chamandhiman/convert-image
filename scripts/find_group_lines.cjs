const fs = require('fs');
const content = fs.readFileSync('src/pages/EditImagePage/EditImagePage.jsx', 'utf8');
const lines = content.split('\n');
lines.forEach((line, idx) => {
  if (line.includes('Group') && (line.includes('handle') || line.includes('function') || line.includes('const '))) {
    console.log((idx + 1) + ': ' + line);
  }
});

