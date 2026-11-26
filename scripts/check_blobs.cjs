const { execSync } = require('child_process');
const fs = require('fs');

try {
  // Check dangling blobs in git
  const out = execSync('git fsck --lost-found', { encoding: 'utf8' });
  console.log('fsck output:', out.slice(0, 500));
} catch (e) {
  console.error(e.message);
}

