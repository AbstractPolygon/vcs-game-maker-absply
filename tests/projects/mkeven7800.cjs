// usage: node tests/projects/mkeven7800.cjs -> tests/projects/even_7800.vcsgm: move_7800.vcsgm (mkmove7800.cjs) with the Options tab's
// Even out left and right speed on (evenSpeed7800, asked 2026-12-22), and a Player 7 at 10, 140 moved by Change x by 1 every frame. Check
// it with js7800/ramwatch.cjs: every move across 0.55 (141/256) of what move_7800 gives (Player 3 fired at speed 1: 0.55 a pixel a frame;
// Missile 0 at speed 3: 1.65; Player 0's Move to at speed 2: 2 on 141 of 256 frames), the moves down as they are; Player 7 0.55 a frame.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const project = yaml.load(fs.readFileSync(path.join(dir, 'move_7800.vcsgm'), 'utf8'));
project.configuration.evenSpeed7800 = true;
const change = '<block type="sprite_player_change"><field name="PLAYER">7</field><field name="VAR">player7x</field><field name="LOOP">TRUE</field>' +
  '<value name="DELTA"><shadow type="math_number"><field name="NUM">1</field></shadow></value></block>';
const place = (what, n) => `<block type="sprite_player_set"><field name="PLAYER">7</field><field name="VAR">player7${what}</field>` +
  `<field name="LOOP">TRUE</field><value name="VALUE"><block type="math_number"><field name="NUM">${n}</field></block></value></block>`;
const xml = project['blockly-workspace'];
const update = '<block type="event_block" x="600" y="0"><field name="EVENT">gameplay_update</field><statement name="DO">' + change +
  '</statement></block>';
// (Player 7 placed at the start of the game, after the blocks there: the first gameplay_start statement gets it ahead of them.)
const withStart = xml.replace(/(<field name="EVENT">gameplay_start<\/field>\s*<statement name="DO">)/,
    `$1${place('x', 10).replace(/<\/block>$/, `<next>${place('y', 140).replace(/<\/block>$/, '<next>')}`)}`);
if (withStart === xml) throw new Error('no gameplay_start event in move_7800.vcsgm');
// (The two placing blocks' <next> close after the first block that was there: its end is found by counting blocks.)
const at = withStart.indexOf('<next>', withStart.indexOf('player7y')) + '<next>'.length;
let depth = 0;
let i = at;
const tag = /<(\/?)block\b[^>]*?(\/?)>/g;
tag.lastIndex = at;
let m;
while ((m = tag.exec(withStart))) {
  if (m[2]) continue;
  depth += m[1] ? -1 : 1;
  if (depth === 0) {
    i = tag.lastIndex;
    break;
  }
}
const done = withStart.slice(0, i) + '</next></block></next></block>' + withStart.slice(i);
project['blockly-workspace'] = done.replace(/<\/xml>\s*$/, `${update}</xml>`);
fs.writeFileSync(path.join(dir, 'even_7800.vcsgm'), yaml.dump(project, {lineWidth: -1}));
console.log('wrote even_7800.vcsgm');
