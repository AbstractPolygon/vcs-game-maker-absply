// Steps for cdp2c.cjs: the Playfield tab's Import .tmx of a 7800 project (utils/tmx-7800.js), with the maps of tests/projects/tmx7800
// (made by projects/mktmx7800.cjs). VCSGM_PATH = a 7800 project with the default palettes and 160A tiles of 8 by 16 (empty_7800.vcsgm).
// 1. map.tmx with only its .tmx selected: the error naming the missing files; 2. map.tmx, tiles.png, extra.tsx, extra.png into a new
// background after the first; 3. mapz.tmx (base64 + zlib) with Replace this background on the first; 4. Undo of 3. Prints the tiles
// added (id, palette, solid, rows), the maps' first rows and the messages.
// usage (from tests/browser): VCSGM_PATH=.../empty_7800.vcsgm STEPS=./tmximport7800.cjs node cdp2c.cjs
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '../projects/tmx7800');
const fileJs = (name) => `new File([Uint8Array.from(atob('${fs.readFileSync(path.join(DIR, name)).toString('base64')}'), (c) => c.charCodeAt(0))], '${name}')`;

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
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) { await sleep(1000); if (await evaluate("document.querySelectorAll('.background-card').length")) break; }
  await sleep(1500);
  // The app's file dialog (utils/file.js) gets the files given here instead of opening.
  await evaluate(`(() => {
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
  const state = () => evaluate(`(() => {
    const data = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    return JSON.stringify({tiles: data.tiles7800.map((t) => ({id: t.id, palette: t.palette7800, solid: t.solid, rows: t.pixels.slice(0, 6).map((r) => r.join('')).join(' ')})),
      maps: data.backgrounds.map((b) => ({id: b.id, name: b.name, size: b.map7800.width + 'x' + b.map7800.height, rows: b.map7800.cells.slice(0, 3).map((r) => r.slice(0, 6).join(','))}))});
  })()`);
  const message = () => evaluate(`(() => { const pre = [...document.querySelectorAll('pre')].map((p) => p.innerText).filter(Boolean); return pre.join(' | '); })()`);
  const closeMessage = () => evaluate(`(() => { const b = [...document.querySelectorAll('.v-dialog--active button, .v-dialog button')].find((x) => /close|ok|dismiss/i.test(x.textContent)); if (b) b.click(); return !!b; })()`);
  const runImport = async (card, names, replace) => {
    await evaluate(`window.__files = [${names.map(fileJs).join(', ')}]`);
    await evaluate(`document.querySelectorAll('.background-card')[${card}].querySelector('button[title^="Import a Tiled map"]').click()`);
    await sleep(700);
    await evaluate(`(() => {
      const box = [...document.querySelectorAll('.import-tmx-menu input[type=checkbox]')].pop();
      if (box && box.checked !== ${!!replace}) box.click();
    })()`);
    await sleep(300);
    await evaluate(`[...document.querySelectorAll('.import-tmx-menu button')].pop().click()`);
    await sleep(2500);
  };
  console.log('before', await state());
  await runImport(0, ['map.tmx'], false);
  console.log('1 message:', await message());
  console.log('1 state', await state());
  await closeMessage();
  await sleep(500);
  await runImport(0, ['map.tmx', 'tiles.png', 'extra.tsx', 'extra.png'], false);
  console.log('2 message:', await message());
  console.log('2 state', await state());
  await closeMessage();
  await sleep(500);
  await runImport(0, ['mapz.tmx', 'tiles.png', 'extra.tsx', 'extra.png'], true);
  console.log('3 message:', await message());
  console.log('3 state', await state());
  await closeMessage();
  await sleep(500);
  const undid = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^undo/i.test(x.getAttribute('title') || '')); if (b) b.click(); return b ? b.getAttribute('title') : null; })()`);
  await sleep(1000);
  console.log('4 undo button:', undid);
  console.log('4 state', await state());
};
