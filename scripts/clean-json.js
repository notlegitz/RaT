const fs = require('fs');
const p = 'data/changelog.json';
const clean = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
JSON.parse(clean);
fs.writeFileSync(p, clean, 'utf8');
console.log('BOM eliminado y JSON v?lido');
