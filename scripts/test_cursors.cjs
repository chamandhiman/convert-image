const encodeSvg = (svg) => 'data:image/svg+xml,' + encodeURIComponent(svg.trim());

const penSvg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>
  <g transform='translate(0, 0)'>
    <path d='M1 1 L3 7.5 C3.5 10 5.5 12 8 13 L12.5 13.5 L13.5 12.5 L13 8 C12 5.5 10 3.5 7.5 3 Z' fill='#ffffff' stroke='#000000' stroke-width='1.5' stroke-linejoin='round'/>
    <path d='M8 13 L13.5 18.5 L17.5 14.5 L12 9 Z' fill='#000000' stroke='#000000' stroke-width='1' stroke-linejoin='round'/>
    <line x1='1.5' y1='1.5' x2='7' y2='7' stroke='#000000' stroke-width='1.5'/>
    <circle cx='7' cy='7' r='1.2' fill='#000000'/>
  </g>
</svg>`;

const penAddSvg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>
  <g transform='translate(0, 0)'>
    <path d='M1 1 L3 7.5 C3.5 10 5.5 12 8 13 L12.5 13.5 L13.5 12.5 L13 8 C12 5.5 10 3.5 7.5 3 Z' fill='#ffffff' stroke='#000000' stroke-width='1.5' stroke-linejoin='round'/>
    <path d='M8 13 L13.5 18.5 L17.5 14.5 L12 9 Z' fill='#000000' stroke='#000000' stroke-width='1' stroke-linejoin='round'/>
    <line x1='1.5' y1='1.5' x2='7' y2='7' stroke='#000000' stroke-width='1.5'/>
    <circle cx='7' cy='7' r='1.2' fill='#000000'/>
    <!-- Plus indicator with white outline halo -->
    <path d='M21 4 V14 M16 9 H26' stroke='#ffffff' stroke-width='4' stroke-linecap='square'/>
    <path d='M21 4 V14 M16 9 H26' stroke='#000000' stroke-width='2' stroke-linecap='square'/>
  </g>
</svg>`;

const penDeleteSvg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>
  <g transform='translate(0, 0)'>
    <path d='M1 1 L3 7.5 C3.5 10 5.5 12 8 13 L12.5 13.5 L13.5 12.5 L13 8 C12 5.5 10 3.5 7.5 3 Z' fill='#ffffff' stroke='#000000' stroke-width='1.5' stroke-linejoin='round'/>
    <path d='M8 13 L13.5 18.5 L17.5 14.5 L12 9 Z' fill='#000000' stroke='#000000' stroke-width='1' stroke-linejoin='round'/>
    <line x1='1.5' y1='1.5' x2='7' y2='7' stroke='#000000' stroke-width='1.5'/>
    <circle cx='7' cy='7' r='1.2' fill='#000000'/>
    <!-- Minus indicator with white outline halo -->
    <path d='M16 9 H26' stroke='#ffffff' stroke-width='4' stroke-linecap='square'/>
    <path d='M16 9 H26' stroke='#000000' stroke-width='2' stroke-linecap='square'/>
  </g>
</svg>`;

const directSelectSvg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>
  <path d='M1 1 L1 17 L5.5 13.5 L9.5 22 L12.5 20.5 L8.5 12 L14 12 Z' fill='#ffffff' stroke='#000000' stroke-width='1.5' stroke-linejoin='round'/>
</svg>`;

const convertPointSvg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'>
  <path d='M3 15 L9 3 L15 15' fill='none' stroke='#ffffff' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/>
  <path d='M3 15 L9 3 L15 15' fill='none' stroke='#000000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/>
</svg>`;

console.log('Pen length:', encodeSvg(penSvg).length);
console.log('Add length:', encodeSvg(penAddSvg).length);
console.log('Delete length:', encodeSvg(penDeleteSvg).length);
console.log('DirectSelect length:', encodeSvg(directSelectSvg).length);
console.log('ConvertPoint length:', encodeSvg(convertPointSvg).length);

