// Compares two cardpartsnap.cjs (or flatbtnsnap.cjs) snapshots as sets: each tab's rows that are the same in every field pair up, whatever
// their order or their classes' order; prints the rows left over on either side (none: the same). For a change that moves parts in page order, which
// flatbtnposdiff.cjs (page order) would show as every row after it changed.
// usage: node snapsetdiff.cjs before.json after.json
const fs = require('fs');
const [a, b] = process.argv.slice(2).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
// (The class names sorted: a part's classes in another order are the same part.)
const key = (row) => JSON.stringify({...row, cls: (row.cls || '').split('.').sort().join('.')});
for (const tab of new Set([...Object.keys(a), ...Object.keys(b)])) {
  const left = (a[tab] || []).map(key);
  const right = (b[tab] || []).map(key);
  const count = new Map();
  for (const r of right) count.set(r, (count.get(r) || 0) + 1);
  const gone = [];
  for (const r of left) {
    if (count.get(r)) count.set(r, count.get(r) - 1); else gone.push(r);
  }
  const added = [...count].flatMap(([r, n]) => Array(n).fill(r));
  for (const r of gone) console.log(tab, '- ', r);
  for (const r of added) console.log(tab, '+ ', r);
}
