// usage: node paletteimport7800.cjs -> the cases of fitImportPalettes7800 (src/utils/palette-import-7800.js, the colors of images imported on
// the second console): a graphic in the palette that holds its colors, a question when none does, an overwritten palette shared by the
// graphics after it, the nearest palette, the screen color see-through in an image without see-through pixels, a group of 4 palettes, a
// stopped import. Prints each case that does not give what it should, then the count.
const P = require('../lib/paths.cjs');
const path = require('path');
const fs = require('fs');
const os = require('os');
const esbuild = require(P.REPO + 'node_modules/esbuild');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paletteimport-'));
  const out = path.join(dir, 'pi.cjs');
  await esbuild.build({
    stdin: {contents: "export * from './src/utils/palette-import-7800.js'; export {NTSC_7800_COLORS} from './src/utils/palette-7800.js';",
      resolveDir: P.REPO, loader: 'js'},
    bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error',
  });
  const m = require(out);
  const rgb = (byte) => [0, 2, 4].map((k) => parseInt(m.NTSC_7800_COLORS[byte].slice(k, k + 2), 16));
  // A frame of the bytes given (null see-through), one row.
  const frameOf = (bytes) => [bytes.map((byte) => (byte === null ? null : rgb(byte)))];
  const palettes = () => [[0x34, 0x3a, 0x0f], [0x84, 0x8a, 0x0f], [0xc4, 0xca, 0x0f], [0x14, 0x1a, 0x0f], [0x54, 0x5a, 0x0f],
    [0x24, 0x2a, 0x0f], [0xa4, 0xaa, 0x0f], [0x04, 0x0a, 0x0f]];
  let failures = 0;
  const check = (name, ok, detail) => {
    if (!ok) {
      failures += 1;
      console.log(`FAIL ${name}: ${detail}`);
    }
  };
  const asker = (answers) => {
    const asked = [];
    const ask = async (request) => {
      asked.push(request);
      const answer = answers.shift();
      if (answer === 'stop') throw new Error('import stopped');
      return answer;
    };
    return {ask, asked};
  };

  // 1. Colors all in palette 2: palette 2, no question, each pixel its color's number.
  {
    const {ask, asked} = asker([]);
    const r = await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([null, 0xc4, 0xca, 0x0f])]}], palettes(), ask);
    check('held', asked.length === 0 && r.results[0].palette === 2 && !r.changed &&
      JSON.stringify(r.results[0].frames[0]) === JSON.stringify([[0, 1, 2, 3]]), JSON.stringify({asked: asked.length, r}));
  }
  // 2. The palette it has is taken first when it holds the colors (0x0f is in every palette).
  {
    const {ask} = asker([]);
    const r = await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([0x0f])], palette: 6}], palettes(), ask);
    check('its palette first', r.results[0].palette === 6, JSON.stringify(r.results[0]));
  }
  // 3. New colors, overwritten into palette 5; a second graphic with some of them shares it without a question.
  {
    const {ask, asked} = asker([{action: 'overwrite', palette: 5}]);
    const r = await m.fitImportPalettes7800([
      {name: 'small', format: '160A', frames: [frameOf([0x46, null])]},
      {name: 'big', format: '160A', frames: [frameOf([0x46, 0x46, 0x76, 0x0f, null])]},
    ], palettes(), ask);
    const p5 = r.palettes[5];
    check('overwrite asked once, for the graphic of more colors', asked.length === 1 && asked[0].name === 'big', asked.map((a) => a.name).join());
    check('overwrite colors', p5.includes(0x46) && p5.includes(0x76) && p5.includes(0x0f) && r.changed, JSON.stringify(p5));
    check('0x0f stays where it was', p5[2] === 0x0f, JSON.stringify(p5));
    check('shared', r.results[0].palette === 5 && r.results[1].palette === 5, JSON.stringify(r.results.map((x) => x.palette)));
    check('other palettes kept', JSON.stringify(r.palettes.filter((_, i) => i !== 5)) === JSON.stringify(palettes().filter((_, i) => i !== 5)), '');
    check('pixel numbers', JSON.stringify(r.results[1].frames[0][0]) === JSON.stringify([p5.indexOf(0x46) + 1, p5.indexOf(0x46) + 1,
      p5.indexOf(0x76) + 1, 3, 0]), JSON.stringify(r.results[1].frames[0]));
  }
  // 4. Nearest: no palette changes, the nearest palette (0x86 is next to palette 1's 0x84).
  {
    const {ask, asked} = asker([{action: 'nearest'}]);
    const r = await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([0x86, 0x8a])]}], palettes(), ask);
    check('nearest', asked.length === 1 && asked[0].nearest === 1 && r.results[0].palette === 1 && !r.changed &&
      JSON.stringify(r.results[0].frames[0]) === JSON.stringify([[1, 2]]), JSON.stringify({nearest: asked[0] && asked[0].nearest, r: r.results[0]}));
  }
  // 5. Nearest for all: one question for two graphics of different colors.
  {
    const {ask, asked} = asker([{action: 'nearest-all'}]);
    await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([0x46])]}, {name: 'b', format: '160A', frames: [frameOf([0x66])]}],
        palettes(), ask);
    check('nearest for all', asked.length === 1, String(asked.length));
  }
  // 6. An image without see-through pixels: the screen color is see-through; with one, it is a color.
  {
    const {ask} = asker([]);
    const r = await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([0x00, 0x34, 0x00])]}], palettes(), ask, 0x00);
    check('screen color see-through', JSON.stringify(r.results[0].frames[0]) === JSON.stringify([[0, 1, 0]]), JSON.stringify(r.results[0]));
    const {ask: ask2, asked: asked2} = asker([{action: 'nearest'}]);
    const r2 = await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([0x00, 0x34, null])]}], palettes(), ask2, 0x00);
    check('screen color kept with see-through pixels', asked2.length === 1 && r2.results[0].frames[0][0][0] !== 0, JSON.stringify(r2.results[0]));
  }
  // 7. 160B: 12 colors of a group, overwritten into the group 4 to 7.
  {
    const colors = [0x16, 0x26, 0x36, 0x46, 0x56, 0x66, 0x76, 0x86, 0x96, 0xa6, 0xb6, 0xc6];
    const {ask, asked} = asker([{action: 'overwrite', palette: 4}]);
    const r = await m.fitImportPalettes7800([{name: 'a', format: '160B', frames: [frameOf(colors)]}], palettes(), ask);
    const group = r.palettes.slice(4).flat();
    check('160B choices', asked.length === 1 && asked[0].choices.map((c) => c.palette).join() === '0,4' && asked[0].choices[0].colors.length === 12,
      JSON.stringify(asked[0] && asked[0].choices.map((c) => [c.palette, c.colors.length])));
    check('160B group', colors.every((byte) => group.includes(byte)) && JSON.stringify(r.palettes.slice(0, 4)) === JSON.stringify(palettes().slice(0, 4)),
      JSON.stringify(r.palettes));
    check('160B values', JSON.stringify(r.results[0].frames[0][0]) === JSON.stringify(colors.map((byte) => group.indexOf(byte) + 1)),
      JSON.stringify(r.results[0].frames[0]));
  }
  // 8. Only the palettes allowed (a picture added to keeps its palette): nearest is among them.
  {
    const {ask, asked} = asker([{action: 'nearest'}]);
    const r = await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([0x86])], starts: [3], palette: 3}], palettes(), ask);
    check('allowed palettes', asked[0].choices.length === 1 && r.results[0].palette === 3, JSON.stringify(r.results[0]));
  }
  // 9. A stopped import throws.
  {
    const {ask} = asker(['stop']);
    let threw = false;
    try {
      await m.fitImportPalettes7800([{name: 'a', format: '160A', frames: [frameOf([0x46])]}], palettes(), ask);
    } catch (err) {
      threw = err.message === 'import stopped';
    }
    check('stopped', threw, '');
  }
  // 10. 320A: one color a palette (its color 2).
  {
    const {ask, asked} = asker([{action: 'overwrite', palette: 7}]);
    const r = await m.fitImportPalettes7800([{name: 'a', format: '320A', frames: [frameOf([0x46, null])]}], palettes(), ask);
    check('320A', asked.length === 1 && r.palettes[7][1] === 0x46 && r.results[0].palette === 7 &&
      JSON.stringify(r.results[0].frames[0]) === JSON.stringify([[1, 0]]), JSON.stringify({p7: r.palettes[7], r: r.results[0]}));
  }
  fs.rmSync(dir, {recursive: true, force: true});
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exit(failures ? 1 : 0);
})();
