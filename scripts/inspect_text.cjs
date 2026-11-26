const fs = require('fs');
const c = fs.readFileSync('src/pages/EditImagePage/EditImagePage.jsx', 'utf8');
const lines = c.split('\n');
lines.forEach((l, i) => {
  if (l.includes("type: 'text'") || l.includes('activeTextDraft') || l.includes('handleAddTextLayer') || l.includes('createTextLayer')) {
    console.log((i+1) + ': ' + l.trim());
  }
});

