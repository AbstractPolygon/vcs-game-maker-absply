// usage: node tests/projects/mksprites7800.cjs [N] -> tests/projects/sprites<N>_7800.vcsgm (from bg_7800.vcsgm: the map "Wide", the
// animation Box 8x8): the Options tab's Sprites at N (128 when not given; asked 2026-12-17: more sprites on the second console), every one
// of Sprite 0 to N-1 shown, set at Gameplay start in rows of 16 (x 9 clocks apart, y 14 lines apart, so they spread over the zones), and
// Gameplay update moving each right one clock a frame and counting the game's frames in fc. A frame of the game that takes longer than
// a frame of the screen shows as fc going up slower than the screen's frames: read fc with js7800/ramwatch.cjs (every 60 frames).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const count = Number(process.argv[2]) || 128;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const setSprite = (n, variable, value) => `<block type="sprite_player_set"><field name="PLAYER">${n}</field>` +
  `<field name="VAR">player${n}${variable}</field><value name="VALUE">${num(value)}</value></block>`;
const right = (n) => `<block type="sprite_player_change"><field name="PLAYER">${n}</field><field name="VAR">player${n}x</field>` +
  `<value name="DELTA">${num(1)}</value></block>`;
const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
doc.configuration.sprites7800 = count;
const sprites = Array.from({length: count}, (_, n) => n);
const start = sprites.flatMap((n) => [setSprite(n, 'x', (n % 16) * 9), setSprite(n, 'y', 4 + Math.floor(n / 16) * 14)]);
const update = [change('fc'), ...sprites.map(right)];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable></variables>' +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = `Sprites ${count} 7800`;
fs.writeFileSync(path.join(dir, `sprites${count}_7800.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
console.log(`wrote sprites${count}_7800.vcsgm`);
