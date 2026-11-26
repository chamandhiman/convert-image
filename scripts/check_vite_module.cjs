const fs = require('fs');

async function main() {
  const res = await fetch('http://localhost:5173/src/pages/EditImagePage/EditImagePage.jsx');
  const text = await res.text();
  console.log('First 200 chars:', text.slice(0, 200));
  console.log('Includes Unified Layers Stack:', text.includes('Unified Layers Stack'));
  console.log('Includes clippingMask:', text.includes('clippingMask'));
  console.log('Includes MultiTransformOverlay:', text.includes('MultiTransformOverlay'));
}

main();

