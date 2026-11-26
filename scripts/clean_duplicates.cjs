const fs = require('fs');

const file = 'src/pages/EditImagePage/EditImagePage.jsx';
let content = fs.readFileSync(file, 'utf8');

const startMarker = 'export function getDescendantIds(parentId, allLayers) {';
const endMarker = 'export function EditImagePage({ embedded, embeddedOnly }) {';

const p1 = content.indexOf(startMarker);
const p2 = content.indexOf(endMarker);

if (p1 === -1 || p2 === -1) {
  console.error('Markers not found! p1 =', p1, 'p2 =', p2);
  process.exit(1);
}

const replacement = `export function getDescendantIds(parentId, allLayers) {
  const result = [];
  const queue = [parentId];
  while (queue.length > 0) {
    const curId = queue.shift();
    const children = allLayers.filter((l) => l.parentId === curId || (!l.parentId && l.groupId === curId));
    children.forEach((c) => {
      result.push(c.id);
      if (c.type === 'group' || c.isGroup) {
        queue.push(c.id);
      }
    });
  }
  return result;
}

export function isHiddenByAncestor(layer, allLayers) {
  let cur = layer;
  while (cur && cur.parentId) {
    const parent = allLayers.find((l) => l.id === cur.parentId);
    if (!parent) break;
    if (parent.hidden) return true;
    cur = parent;
  }
  return false;
}

export function isLockedByAncestor(layer, allLayers) {
  let cur = layer;
  while (cur && cur.parentId) {
    const parent = allLayers.find((l) => l.id === cur.parentId);
    if (!parent) break;
    if (parent.locked) return true;
    cur = parent;
  }
  return false;
}

export function getAncestorOpacity(layer, allLayers) {
  let mult = 1.0;
  let cur = layer;
  while (cur && cur.parentId) {
    const parent = allLayers.find((l) => l.id === cur.parentId);
    if (!parent) break;
    mult *= (parent.opacity ?? 100) / 100;
    cur = parent;
  }
  return mult;
}

`;

content = content.slice(0, p1) + replacement + content.slice(p2);
fs.writeFileSync(file, content, 'utf8');
console.log('Successfully cleaned duplicate definitions in EditImagePage.jsx!');

