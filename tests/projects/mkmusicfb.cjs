// usage: node tests/projects/mkmusicfb.cjs -> tests/projects/musicfb_<std|dpc|pxe>.vcsgm from music_<kernel>.vcsgm (mkmusic.cjs) with a "Set max
// sound volume" block (15, so the sound is the same) at the start of gameplay: a project with the limit has no shared player (see
// musicSharedGroup in generators/bbasic/music.js), so these play the song through the per-channel player on every kernel.
// tests/emulator/audiotrace.cjs records the sound; music_<kernel> and musicfb_<kernel> play the same notes.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const LIMIT = '<block type="soundfx_max_volume"><value name="VALUE"><block type="math_number"><field name="NUM">15</field></block></value><next>';
['std', 'dpc', 'pxe'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `music_${kernel}.vcsgm`), 'utf8'));
  const play = /<block type="music_play_song">.*?<\/block>/.exec(doc['blockly-workspace']);
  if (!play) throw new Error(`music_${kernel}: no Play song block`);
  doc['blockly-workspace'] = doc['blockly-workspace'].replace(play[0], `${LIMIT}${play[0]}</next></block>`);
  doc.configuration.projectTitle = `Music fallback ${kernel}`;
  fs.writeFileSync(path.join(dir, `musicfb_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
