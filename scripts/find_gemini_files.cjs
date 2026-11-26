const fs = require('fs');
const path = require('path');

const base = 'C:\\Users\\chaman.dhiman\\.gemini\\antigravity';
function walk(dir, maxDepth = 4) {
  if (maxDepth <= 0) return [];
  let results = [];
  try {
    const list = fs.readdirSync(dir);
    for (const file of list) {
      if (file === 'logs' || file === 'node_modules' || file === '.git') continue;
      const full = path.join(dir, file);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        results.push(...walk(full, maxDepth - 1));
      } else if (file.includes('EditImagePage') || (stat.size > 200000 && stat.size < 600000 && file.endsWith('.jsx'))) {
        results.push({ path: full, size: stat.size, time: stat.mtimeMs });
      }
    }
  } catch (e) { }
  return results;
}

const found = walk(base);
console.log('Found:', found);

