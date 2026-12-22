// Compares two pagestylesnap.cjs snapshots tab by tab, element by element in page order: prints the tabs whose element lists differ in
// length, and each element whose classes, place or style hash differs (up to 15 a tab).
// usage: node pagestylediff.cjs before.json after.json
const fs = require('fs');
const [a, b] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
let total = 0;
for (const tab of Object.keys(a)) {
  const x = a[tab]; const y = b[tab] || [];
  const lines = [];
  if (x.length !== y.length) lines.push(`  count ${x.length} -> ${y.length}`);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i][0] !== y[i][0] || x[i][1] !== y[i][1] || x[i][2] !== y[i][2]) {
      total++;
      if (lines.length < 15) {
        let what = '';
        if (x[i][3] && y[i][3]) {
          const p = x[i][3].split(';'); const q = y[i][3].split(';');
          what = ' ' + p.filter((v, k) => v !== q[k]).slice(0, 4).map((v) => v + ' -> ' + (q[p.indexOf(v)] || '')).join(', ');
        }
        lines.push(`  ${i} ${x[i][0]} ${x[i][1]}${x[i][0] !== y[i][0] ? ' class ' + y[i][0] : ''}${x[i][1] !== y[i][1] ? ' at ' + y[i][1] : ''}${x[i][2] !== y[i][2] ? ' style' : ''}${what}`);
      }
    }
  }
  console.log(tab, x.length, lines.length ? 'DIFFERENT' : 'same');
  lines.forEach((l) => console.log(l));
}
console.log('differing elements', total);
