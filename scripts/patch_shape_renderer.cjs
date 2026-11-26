const fs = require('fs');
let lines = fs.readFileSync('src/pages/EditImagePage/EditImagePage.jsx', 'utf8').split('\n');

const replacementLines = [
  '                                  {(layer.shapeType === \'rounded-rect\' || (layer.shapeType === \'rect\' && layer.cornerRadii)) ? (',
  '                                    <path',
  '                                      d={getRoundedRectPath(layer.width, layer.height, getLayerCornerRadii(layer))}',
  '                                      fill={effectiveShapeFill}',
  '                                      stroke={effectiveStroke}',
  '                                      strokeWidth={effectiveStrokeWidth}',
  '                                      strokeOpacity={effectiveStrokeOpacity}',
  '                                    />',
  '                                  ) : layer.shapeType === \'rect\' ? (',
  '                                    <rect',
  '                                      x=\"0\"',
  '                                      y=\"0\"',
  '                                      width={layer.width}',
  '                                      height={layer.height}',
  '                                      rx={layer.borderRadius || 0}',
  '                                      fill={effectiveShapeFill}',
  '                                      stroke={effectiveStroke}',
  '                                      strokeWidth={effectiveStrokeWidth}',
  '                                      strokeOpacity={effectiveStrokeOpacity}',
  '                                    />',
  '                                  ) : null}'
];

lines.splice(9005, 26, ...replacementLines);

// Also update baseClipLayer rounded-rect
const idxClip = lines.findIndex((l) => l.includes("baseClipLayer.shapeType === 'rounded-rect'"));
if (idxClip !== -1) {
  lines.splice(idxClip, 3,
    '                                    {baseClipLayer.shapeType === \'rounded-rect\' && (',
    '                                      <path d={getRoundedRectPath(bw, bh, getLayerCornerRadii(baseClipLayer))} />',
    '                                    )}'
  );
  console.log('Updated baseClipLayer rounded rect at line ' + idxClip);
}

fs.writeFileSync('src/pages/EditImagePage/EditImagePage.jsx', lines.join('\n'), 'utf8');
console.log('Successfully spliced shape path rendering!');
