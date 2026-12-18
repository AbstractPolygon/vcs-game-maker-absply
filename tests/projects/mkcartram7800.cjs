// usage: node tests/projects/mkcartram7800.cjs -> tests/projects/cartram_7800.vcsgm and cartram32k_7800.vcsgm (from bg_7800.vcsgm): the
// cartridge's RAM on the second console (asked 2026-12-17). 128 sprites (about 900 bytes of tables) and eight lists of 128 items (1024
// bytes): more than the console's 1.5K from $2200. cartram_7800 has the ROM size 128kRAM (the rest goes to the cartridge's RAM from
// $4000) and builds; cartram32k_7800 has 32k and fails with "Too many variables".
// Gameplay start shows the sprites in rows of 16 (as mksprites7800.cjs), puts 11 to 88 in item 127 of the lists l1 to l8 and 99 in item 0
// of l8; Gameplay update counts the frames in fc, moves every sprite right a clock and reads the items back into r1 to r8 and r9 (l8
// item 0), so js7800/ramwatch.cjs reads r1 to r9 as 11 22 33 44 55 66 77 88 99.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const count = 128;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const setSprite = (n, variable, value) => `<block type="sprite_player_set"><field name="PLAYER">${n}</field>` +
  `<field name="VAR">player${n}${variable}</field><value name="VALUE">${num(value)}</value></block>`;
const right = (n) => `<block type="sprite_player_change"><field name="PLAYER">${n}</field><field name="VAR">player${n}x</field>` +
  `<value name="DELTA">${num(1)}</value></block>`;
const listSet = (list, index, value) => `<block type="list_set"><field name="LIST">${list}</field><value name="INDEX">${num(index)}</value>` +
  `<value name="VALUE">${num(value)}</value></block>`;
const listGet = (list, index) => `<block type="list_get"><field name="LIST">${list}</field><value name="INDEX">${num(index)}</value></block>`;
const define = (name, y) => `<block type="list_define" x="900" y="${y}"><field name="NAME">${name}</field><field name="COUNT">128</field></block>`;
const lists = [1, 2, 3, 4, 5, 6, 7, 8];
const names = ['fc', ...lists.map((k) => `r${k}`), 'r9'];
const sprites = Array.from({length: count}, (_, n) => n);
const start = [...sprites.flatMap((n) => [setSprite(n, 'x', (n % 16) * 9), setSprite(n, 'y', 4 + Math.floor(n / 16) * 14)]),
  ...lists.map((k) => listSet(`l${k}`, 127, k * 11)), listSet('l8', 0, 99)];
const update = [change('fc'), ...sprites.map(right), ...lists.map((k) => set(`r${k}`, listGet(`l${k}`, 127))), set('r9', listGet('l8', 0))];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
doc.configuration.sprites7800 = count;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) +
  lists.map((k) => define(`l${k}`, 20 + k * 40)).join('') + '</xml>';
doc.configuration.romSize7800 = '128kRAM';
doc.configuration.projectTitle = 'Cart RAM 7800';
fs.writeFileSync(path.join(dir, 'cartram_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
doc.configuration.romSize7800 = '32k';
doc.configuration.projectTitle = 'Cart RAM 32k 7800';
fs.writeFileSync(path.join(dir, 'cartram32k_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote cartram_7800.vcsgm and cartram32k_7800.vcsgm');
