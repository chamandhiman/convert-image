const fs = require('fs');
const path = require('path');

const dir = 'dist/assets';
if (fs.existsSync(dir)) {
  const files = fs.readdirSync(dir);
  console.log('dist files:', files);
} else {
  console.log('no dist/assets');
}

