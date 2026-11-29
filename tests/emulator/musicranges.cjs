// usage: node musicranges.cjs build -> the RANGES value for audiotrace.cjs of a build saved by tests/browser/loadsym.cjs with the bB, asm and symbol
// hooks on (build.bb.txt, build.asm.txt, build.sym.txt): "player" from the first line of the music engine (after its "Music engine by" rem) to
// _music_update_data_skip, and on DPC+ "chip" for _dpc_audio_update to _dpc_audio_update__end.
const fs = require('fs');
const base = process.argv[2].replace(/\.bin$/, '');
const bb = fs.readFileSync(`${base}.bb.txt`, 'utf8').split(/\r?\n/);
const asm = fs.readFileSync(`${base}.asm.txt`, 'utf8').split(/\r?\n/);
const sym = fs.readFileSync(`${base}.sym.txt`, 'utf8');
const address = (name) => {
  // (A label of bB's assembly can be listed as "0._name" or "_name".)
  const bare = name.replace(/^\./, '').replace(/\./g, '\\.');
  const m = sym.match(new RegExp(`^(?:\\d+\\.)?\\.?${bare}\\s+([0-9a-f]+)`, 'm'));
  return m ? m[1] : null;
};
const engineLine = bb.findIndex((line) => /Music engine by/.test(line)) + 1;
if (!engineLine) throw new Error('no music engine');
// The first bB line label after the rem (asm lines read ".L0139 ;;line 281;;").
const first = asm.map((line) => line.match(/^(\.L\d+) ;;line (\d+);;/)).find((m) => m && +m[2] > engineLine + 1);
const ranges = [`player:${address(first[1])}-${address('._music_update_data_skip')}`];
const chipFrom = address('_dpc_audio_update');
if (chipFrom) ranges.push(`chip:${chipFrom}-${address('_dpc_audio_update__end')}`);
console.log(ranges.join(','));
