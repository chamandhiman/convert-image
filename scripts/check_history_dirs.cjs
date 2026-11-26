const fs = require('fs');
const path = require('path');

const historyDirs = [
  path.join(process.env.APPDATA || '', 'Code', 'User', 'History'),
  path.join(process.env.APPDATA || '', 'Cursor', 'User', 'History'),
  path.join(process.env.APPDATA || '', 'Antigravity', 'User', 'History'),
  'C:\\Users\\chaman.dhiman\\.gemini\\antigravity',
];

for (const dir of historyDirs) {
  if (fs.existsSync(dir)) {
    console.log('Exists:', dir);
  }
}

