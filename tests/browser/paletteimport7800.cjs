// Steps for cdp2c.cjs: the colors of images imported on the second console (utils/palette-import-7800.js, components/PaletteImportDialog7800.vue).
// VCSGM_PATH = tests/projects/empty_7800.vcsgm (the default palettes). 1. The Sprites tab's Import from Aseprite of a sheet (made here) of
// two tags in colors of no palette, $46 $76 $0F ('walk', 2 frames) and $46 alone ('idle'): one question, for walk; palette 5 overwritten
// with them; both animations in palette 5. 2. Undo: the palettes and the animations put back. 3. The Pictures tab: a picture added, one
// image imported with Replace frames, palette 3 overwritten: the title's palette 3, the project's palettes unchanged. Prints the
// question, the palettes, the animations and the pictures.
// usage (from tests/browser): VCSGM_PATH=.../tests/projects/empty_7800.vcsgm STEPS=./paletteimport7800.cjs node cdp2c.cjs
const zlib = require('zlib');
const fs = require('fs');
const P = require('../lib/paths.cjs');
const REPO = P.REPO;

const crcTable = Array.from({length: 256}, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const png = (width, height, rows) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.concat(rows.map((row) => Buffer.from([0, ...row.flat()])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))]);
};

module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  // The colors as the app shows them (its NTSC table).
  const table = fs.readFileSync(REPO + 'src/utils/palettes-7800-data.js', 'utf8').match(/'[0-9a-fA-F]{6}'/g).slice(0, 256).map((s) => s.slice(1, 7));
  const rgba = (byte) => [...[0, 2, 4].map((k) => parseInt(table[byte].slice(k, k + 2), 16)), 255];
  const T = [0, 0, 0, 0];
  const A = rgba(0x46);
  const B = rgba(0x76);
  const C = rgba(0x0f);
  // Three frames of 8x4: 0 and 1 in A, B, C; 2 in A only.
  const frame = (k) => Array.from({length: 4}, (_, y) => Array.from({length: 8}, (_, x) => (k === 2 ? (x < 4 ? A : T) : [A, B, C, T][(x + y + k) % 4])));
  const rows = Array.from({length: 4}, (_, y) => [0, 1, 2].flatMap((k) => frame(k)[y]));
  const sheet = png(24, 4, rows);
  const json = JSON.stringify({frames: [0, 1, 2].map((k) => ({filename: `f${k}`, frame: {x: k * 8, y: 0, w: 8, h: 4}, duration: 100})),
    meta: {image: 'sheet.png', frameTags: [{name: 'idle', from: 2, to: 2, direction: 'forward'}, {name: 'walk', from: 0, to: 1, direction: 'forward'}]}});
  const fileJs = (name, buf) => `new File([Uint8Array.from(atob('${buf.toString('base64')}'), (c) => c.charCodeAt(0))], '${name}')`;

  const hookFiles = () => evaluate(`(() => {
    if (window.__hooked) return;
    window.__hooked = true;
    const click = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function() {
      if (this.type !== 'file' || !window.__files) return click.call(this);
      const dt = new DataTransfer();
      window.__files.forEach((file) => dt.items.add(file));
      window.__files = null;
      this.files = dt.files;
      setTimeout(() => this.onchange.call(this, {}), 0);
    };
  })()`);
  const dialog = () => evaluate(`(() => { const d = document.querySelector('.palette-import-7800'); return d ? d.innerText.replace(/\\s+/g, ' ') : null; })()`);
  const config = () => evaluate(`JSON.stringify((JSON.parse(localStorage.getItem('vcs-game-maker.configuration')) || {}).palettes7800 || null)`);
  const sprites = () => evaluate(`(() => { const d = JSON.parse(localStorage.getItem('vcs-game-maker.playerAnimations')); return JSON.stringify(d.animations.map((a) => ({name: a.name, format: a.format7800, palette: a.palette7800, frames: a.frames.map((f) => f.pixels.map((r) => r.join('')).join(' '))}))); })()`);
  const errors = () => evaluate(`(() => { const pre = [...document.querySelectorAll('pre')].map((p) => p.innerText).filter(Boolean); return pre.join(' | '); })()`);

  await evaluate(`location.hash = '#/player'`);
  await sleep(4000);
  await hookFiles();
  console.log('before palettes', await config());
  await evaluate(`window.__files = [${fileJs('sheet.json', Buffer.from(json))}, ${fileJs('sheet.png', sheet)}]`);
  await evaluate(`document.querySelector('button[title^="Import from Aseprite"]').click()`);
  await sleep(700);
  await evaluate(`document.querySelector('.import-aseprite-menu button').click()`);
  await sleep(2500);
  console.log('dialog 1:', await dialog());
  // Overwrite palette 5.
  console.log('clicked:', await evaluate(`(() => { const c = [...document.querySelectorAll('.palette-import-7800-choice')].find((x) => /palette 5/.test(x.innerText)); if (c) c.click(); return !!c; })()`));
  await sleep(1500);
  console.log('dialog 2 (none expected):', await dialog());
  console.log('after palettes', await config());
  console.log('after sprites', await sprites());
  console.log('messages:', await errors());
  const undo = () => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^undo/i.test(x.getAttribute('title') || '')); if (b) b.click(); return b ? b.getAttribute('title') + (b.disabled ? ' (disabled)' : '') : null; })()`);
  console.log('undo:', await undo());
  await sleep(1500);
  console.log('undone palettes', await config());
  console.log('undone sprites', await sprites());

  // Pictures tab: one picture's import, with Replace frames, of the walk frame (colors in palette 5 now? undone: not), answered nearest.
  await evaluate(`location.hash = '#/pictures'`);
  await sleep(4000);
  const pics = () => evaluate(`(() => { const d = JSON.parse(localStorage.getItem('vcs-game-maker.pictures7800') || 'null'); return JSON.stringify(d && d.pictures.map((p) => ({id: p.id, palette: p.palette7800, frames: p.frames.map((f) => f.pixels.map((r) => r.join('')).join(' '))}))); })()`);
  const titlePalettes = () => evaluate(`JSON.stringify((JSON.parse(localStorage.getItem('vcs-game-maker.titleScreen')) || {}).palettes7800 || null)`);
  await evaluate(`document.querySelector('button[title="Add picture"]').click()`);
  await sleep(1500);
  console.log('pictures before', await pics());
  console.log('title palettes before', await titlePalettes());
  const cards = await evaluate(`document.querySelectorAll('button[title="Import frames from image files"]').length`);
  console.log('picture import buttons:', cards);
  if (cards) {
    const one = png(8, 4, frame(0));
    await evaluate(`window.__files = [${fileJs('walk.png', one)}]`);
    await evaluate(`document.querySelector('button[title="Import frames from image files"]').click()`);
    await sleep(700);
    await evaluate(`(() => { const box = document.querySelector('.import-picture-menu input[type=checkbox]'); if (box && !box.checked) box.click(); })()`);
    await sleep(300);
    await evaluate(`document.querySelector('.import-picture-menu button').click()`);
    await sleep(2500);
    console.log('picture dialog:', await dialog());
    console.log('clicked:', await evaluate(`(() => { const c = [...document.querySelectorAll('.palette-import-7800-choice')].find((x) => /palette 3/.test(x.innerText)); if (c) c.click(); return !!c; })()`));
    await sleep(1500);
    console.log('pictures after', await pics());
    console.log('title palettes after', await titlePalettes());
    console.log('project palettes (unchanged expected)', await config());
    console.log('messages:', await errors());
  }
  const logs = await evaluate(`JSON.stringify(window.__errs || [])`);
  console.log('page errors', logs);
};
