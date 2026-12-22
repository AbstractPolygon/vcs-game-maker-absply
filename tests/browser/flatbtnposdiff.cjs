// Compares two flatbtnsnap.cjs snapshots button by button in page order (class names may differ between them), and sums up
// the changes: each distinct "field before -> after" with how many buttons and which tabs. usage: node flatbtnposdiff.cjs a.json b.json [-v]
const fs = require('fs');
const [a, b] = process.argv.slice(2, 4).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')));
const verbose = process.argv.includes('-v');
const sums = new Map();
for (const tab of new Set([...Object.keys(a), ...Object.keys(b)])) {
  const before = a[tab] || [];
  const after = b[tab] || [];
  if (before.length !== after.length) console.log(`${tab}: ${before.length} buttons -> ${after.length}`);
  for (let i = 0; i < Math.min(before.length, after.length); i++) {
    const row = before[i];
    const next = after[i];
    for (const f of Object.keys(row)) {
      if (f === 'key' || f === 'cls' || JSON.stringify(row[f]) === JSON.stringify(next[f])) continue;
      const change = `${f} ${row[f]} -> ${next[f]}`;
      if (verbose) console.log(`${tab} #${i} ${row.cls} | ${next.cls}: ${change}`);
      const sum = sums.get(change) || {n: 0, tabs: new Set(), cls: new Set()};
      sum.n++; sum.tabs.add(tab); sum.cls.add(next.cls.replace(/#\d+$/, ''));
      sums.set(change, sum);
    }
  }
}
for (const [change, sum] of [...sums].sort((x, y) => y[1].n - x[1].n)) {
  console.log(`${sum.n}x ${change}  [${[...sum.tabs].join(',')}]  {${[...sum.cls].slice(0, 6).join(' ')}}`);
}
