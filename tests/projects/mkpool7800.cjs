// usage: node tests/projects/mkpool7800.cjs -> tests/projects/pool_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800,
// 8 sprites): the Sprite pool blocks on the 7800basic generator (utils/sprite-pool.js makes a copy of the blocks for each sprite, the
// generator its sprite_pool_visible). Check it with js7800/ramwatch.cjs: _sprx+2, _sprx+3 and _sprs+2, _sprs+3 (bit 0: shown).
// Pool 1 is Players 2 and 3, all released at the start of the game. Every 16 frames a sprite is spawned at 10, 20 (the first free one, P2
// before P3); each shown one moves right 2 a frame and is released (moved away) at x 100 or more, 45 frames after it was spawned. So the
// third spawn finds the pool full (nf, the spawns that found no free sprite, goes to 1), the fourth gets Player 2 again, and so on;
// fr = "pool 1 has a free sprite".
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['nf', 'fr', 'px'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">TRUE</field></block>`;
const pchange = (player, what, by) => `<block type="sprite_player_change"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="DELTA">${num(by)}</value></block>`;
const pget = (player, what) => `<block type="sprite_player_get"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field></block>`;
const id = `<value name="ID">${num(1)}</value>`;
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const every16 = (list) => `<block type="event_frame_every_n"><field name="MASK">15</field><field name="DELTA">1</field><statement name="DO">${chain(list)}</statement></block>`;

const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const animations = [{id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('1', 8, 8)}], previewWidthScale: 1}];

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
const start = [
  '<block type="sprite_pool_define"><field name="ID">1</field><field name="FROM">2</field><field name="TO">3</field></block>',
  `<block type="sprite_pool_release_all">${id}<field name="ORIGIN">TRUE</field></block>`,
];
const update = [
  every16([`<block type="sprite_pool_spawn">${id}<statement name="DO">${chain([pset('pool', 'x', num(10)), pset('pool', 'y', num(20))])}</statement>` +
    `<statement name="FULL">${change('nf')}</statement></block>`]),
  `<block type="sprite_pool_each">${id}<statement name="DO">${chain([pchange('pool', 'x', 2), set('px', pget('pool', 'x')),
    ifThen(compare('GTE', get('px'), num(100)), ['<block type="sprite_pool_release"><field name="ORIGIN">TRUE</field></block>'])])}</statement></block>`,
  set('fr', `<block type="sprite_pool_free">${id}</block>`),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 600) + '</xml>';
doc.configuration.projectTitle = 'Sprite pool 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
fs.writeFileSync(path.join(dir, 'pool_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
