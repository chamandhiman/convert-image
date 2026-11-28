const fs = require('fs');
const { execSync } = require('child_process');

const head = execSync('git show HEAD:src/pages/EditImagePage/EditImagePage.jsx').toString().split('\n');
const cur = fs.readFileSync('src/pages/EditImagePage/EditImagePage.jsx', 'utf8').split('\n');
const hIdx = head.findIndex((l, i) => i > 12400 && l.includes('title="Resize Bottom"'));
const cIdx = cur.findIndex((l, i) => i > 13050 && l.includes('title="Resize Bottom"'));

if (hIdx > 0 && cIdx > 0) {
  let next = [...cur.slice(0, cIdx), ...head.slice(hIdx)].join('\n');
  next = next.replace(
    '{isTextTool &&\n                      layers',
    "{isTextTool && activeTool !== 'text-on-path' && activeTool !== 'text-in-shape' &&\n                      layers"
  );
  next = next.replace(
    'onUpdateLayer={handleUpdateLayer}\n              activeMaskLayerId',
    'onUpdateLayer={handleUpdateLayer}\n              onOpenWarpText={handleOpenWarpModal}\n              activeMaskLayerId'
  );
  next = next.replace(
    '{/* Photoshop Unsaved Changes Confirmation Modal */}',
    `<WarpTextModal
        isOpen={Boolean(warpModalLayerId)}
        initialWarp={layers.find((l) => l.id === warpModalLayerId)?.warp}
        onPreviewWarp={handlePreviewWarp}
        onApplyWarp={handleApplyWarp}
        onCancel={handleCancelWarp}
      />

      {/* Photoshop Unsaved Changes Confirmation Modal */}`
  );
  fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', next);
  console.log('Fixed & restored! Lines:', next.split('\n').length);
} else {
  console.error('Indices not found:', { hIdx, cIdx });
  process.exit(1);
}
