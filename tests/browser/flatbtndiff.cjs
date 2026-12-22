// Compares two flatbtnsnap.cjs snapshots: prints each button whose look changed (tab, key, field: before -> after), and buttons only
// in one of them. usage: node flatbtndiff.cjs before.json after.json
const fs = require('fs');
const [a, b] = process.argv.slice(2).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')));
for (const tab of new Set([...Object.keys(a), ...Object.keys(b)])) {
  const before = new Map((a[tab] || []).map((row) => [row.key, row]));
  const after = new Map((b[tab] || []).map((row) => [row.key, row]));
  for (const [key, row] of before) {
    const next = after.get(key);
    if (!next) {
      console.log(`${tab} ${key}: gone`); continue;
    }
    const changes = Object.keys(row).filter((field) => field !== 'key' && JSON.stringify(row[field]) !== JSON.stringify(next[field]));
    if (changes.length) console.log(`${tab} ${key}: ` + changes.map((f) => `${f} ${row[f]} -> ${next[f]}`).join('; '));
  }
  for (const key of after.keys()) if (!before.has(key)) console.log(`${tab} ${key}: new`);
}
