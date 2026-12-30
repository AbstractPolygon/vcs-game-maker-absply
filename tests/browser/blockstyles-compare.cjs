// usage: node tests/browser/blockstyles-compare.cjs before.json after.json -> the blocks, dropdown choices and toolbox categories whose
// colors differ between two runs of blockstyles.cjs (see there), and those in one run only. A variable dropdown's choices are new ids in
// each run: a choice in one run only counts when its dropdown's colors (all its choices') differ between the runs.
const fs = require('fs');
const [a, b] = process.argv.slice(2).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')));
let differ = 0;
let same = 0;
const show = (...line) => { differ++; if (differ <= 60) console.log(...line); };
const types = new Set([...Object.keys(a.blocks), ...Object.keys(b.blocks)]);
// (The colors of a block's dropdown, all its choices', sorted.)
const fieldColours = (entry, field) => [...new Set(Object.keys(entry).filter((key) => key.startsWith(field + '=')).map((key) => entry[key]))].sort().join(', ');
types.forEach((type) => {
  const [x, y] = [a.blocks[type], b.blocks[type]];
  if (!x || !y) { show(type, x ? 'only in the first' : 'only in the second'); return; }
  const lone = new Set();
  new Set([...Object.keys(x), ...Object.keys(y)]).forEach((key) => {
    if (key in x && key in y) {
      if (x[key] === y[key]) same++;
      else show(type, key, x[key], '->', y[key]);
    } else lone.add(key.split('=')[0]);
  });
  lone.forEach((field) => {
    const [cx, cy] = [fieldColours(x, field), fieldColours(y, field)];
    if (cx === cy) same++;
    else show(type, field, 'choices', cx || '-', '->', cy || '-');
  });
});
const cat = (list) => list.map(([name, colour], i) => `${i} ${name} ${colour}`);
const [ca, cb] = [cat(a.categories), cat(b.categories)];
ca.forEach((line, i) => { if (line !== cb[i]) show('category', line, '->', cb[i] || '-'); else same++; });
if (cb.length > ca.length) cb.slice(ca.length).forEach((line) => show('category - ->', line));
const errorTypes = new Set([...Object.keys(a.errors), ...Object.keys(b.errors)]);
errorTypes.forEach((type) => { if (a.errors[type] !== b.errors[type]) show('not made', type, a.errors[type] || '-', '->', b.errors[type] || '-'); });
console.log(differ ? `${differ} differ` : 'all the same', `(${same} the same: colors, dropdowns and ${ca.length} categories)`);
