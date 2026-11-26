const fs = require('fs');
const path = require('path');

function searchHistory(baseDir) {
  if (!fs.existsSync(baseDir)) return [];
  const entries = fs.readdirSync(baseDir);
  const found = [];
  for (const entry of entries) {
    const full = path.join(baseDir, entry);
    try {
      const stat = fs.statSync(full);
      if (stat.isDirectory()) {
        const subfiles = fs.readdirSync(full);
        const hasEntries = subfiles.find(f => f === 'entries.json');
        if (hasEntries) {
          const json = JSON.parse(fs.readFileSync(path.join(full, 'entries.json'), 'utf8'));
          if (json.resource && json.resource.includes('EditImagePage.jsx')) {
            console.log('Found history folder for EditImagePage.jsx:', full);
            for (const file of json.entries) {
              const histFile = path.join(full, file.id);
              if (fs.existsSync(histFile)) {
                const s = fs.statSync(histFile);
                found.push({ path: histFile, time: file.timestamp || s.mtimeMs, size: s.size });
              }
            }
          }
        }
      }
    } catch (e) { }
  }
  return found;
}

const resCode = searchHistory(path.join(process.env.APPDATA, 'Code', 'User', 'History'));
const resCursor = searchHistory(path.join(process.env.APPDATA, 'Cursor', 'User', 'History'));
const all = [...resCode, ...resCursor].sort((a, b) => b.time - a.time);

console.log('Total history versions found:', all.length);
if (all.length > 0) {
  console.log('Most recent 5:');
  for (const item of all.slice(0, 5)) {
    console.log(new Date(item.time).toISOString(), item.size, item.path);
  }
  const latest = all[0];
  const content = fs.readFileSync(latest.path, 'utf8');
  console.log('Latest file lines:', content.split('\n').length);
  if (content.split('\n').length > 12000) {
    fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', content);
    console.log('RESTORED EditImagePage.jsx FROM CODE HISTORY!');
  }
}

