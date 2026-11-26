const fs = require('fs');
const path = require('path');

const dir = path.join('.git', 'lost-found', 'other');
if (fs.existsSync(dir)) {
  const files = fs.readdirSync(dir);
  console.log('lost-found count:', files.length);
  for (const f of files) {
    const full = path.join(dir, f);
    const stat = fs.statSync(full);
    if (stat.size > 200000) {
      const sample = fs.readFileSync(full, 'utf8');
      if (sample.includes('Unified Layers Stack') && sample.includes('handleToggleClippingMask')) {
        console.log('FOUND IT! File:', f, 'size:', stat.size);
        fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', sample);
        console.log('Restored EditImagePage.jsx!');
        break;
      }
    }
  }
} else {
  console.log('No lost-found dir yet.');
}

