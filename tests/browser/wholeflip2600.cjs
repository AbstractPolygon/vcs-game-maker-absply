// Steps for cdp2c.cjs: the toolbar's Flip horizontally and Flip vertically (nothing selected) on a 2600 background kept as tiles (asked
// 2026-12-28: "flipping tiles seems to change tile pixels sometimes"; views/BackgroundEditor.vue handleMappedPixelsInput). Playfield to tiles,
// then the background's picture flipped left to right and then upside down (the picture's flipHorizontal and flipVertical, as the buttons
// call them). After each: the tiles must be as they were (before the fix each changed cell put its new pixels in its tile, so a tile used in
// two cells took the last one's), the background's pixels the old ones turned, and the pixels the map shows (each cell its tile turned) the
// same as the background's. A cell's tile turns with the picture (its flip bit changed).
// usage (from the repo root): VCSGM_PATH=<abs narrow_set_std_tiles.vcsgm or narrow_set_dpc_tiles.vcsgm> STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 2000, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.editor-canvas')`)) break;
  }
  await sleep(1500);
  const click = (text) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '${text}' ||
    (x.getAttribute('title') || '').startsWith('${text}')); if (!b) return 'none'; b.click(); return b.disabled ? 'disabled' : 'ok'; })()`);
  await evaluate(`[...document.querySelectorAll('.background-collapse-btn')].filter((b) => b.getAttribute('title') === 'Expand this background').forEach((b) => b.click())`);
  await sleep(800);
  console.log('playfield to tiles', await click('Playfield to tiles'));
  await sleep(800);
  console.log('make tiles', await evaluate(`(() => { const b = [...document.querySelectorAll('.v-dialog--active button')].find((x) => x.textContent.trim() === 'Make tiles');
    if (!b) return 'none'; b.click(); return 'ok'; })()`));
  await sleep(1500);
  // The first background kept as tiles, and its picture's editor (the one whose stamp has its map).
  const state = () => evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const bg = b.backgrounds.find((x) => x.tileMap); return JSON.stringify({tiles: b.tileSet.tiles, height: b.tileSet.height, width: b.tileSet.width || 8,
      pixels: bg.pixels.map((r) => r.map((v) => (v ? 1 : 0))), map: bg.tileMap}); })()`).then(JSON.parse);
  const editorOf = `(() => { const c = [...document.querySelectorAll('canvas.editor-canvas')].find((x) => { let v = x.closest('.v-card') && x.closest('.v-card').__vue__;
    for (let i = 0; v && i < 6; i++, v = v.$parent) if (v.$props && 'stamp' in v.$props) return !!(v.stamp && v.stamp.map); return false; });
    const all = []; const walk = (x) => { all.push(x); x.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__);
    return all.find((x) => typeof x.flipHorizontal === 'function' && x.$el && c && x.$el.contains(c)); })()`;
  // The pixels the map shows: each cell its tile's pixels, turned as the cell has it (utils/tilemap-edit.js cellParts and pixelsOfMap).
  const mapPixels = (s) => s.pixels.map((row, y) => row.map((_, x) => {
    const raw = (s.map[Math.floor(y / s.height)] || [])[Math.floor(x / s.width)];
    if (typeof raw !== 'number') return 0;
    const magnitude = Math.abs(raw); const id = magnitude & 0xffff; const flip = !!(magnitude & 0x10000); const mirror = raw < 0;
    const tile = s.tiles.find((t) => t.id === id); if (!tile) return 0;
    const row2 = tile.pixels[flip ? s.height - 1 - (y % s.height) : y % s.height] || [];
    return row2[mirror ? s.width - 1 - (x % s.width) : x % s.width] ? 1 : 0;
  }));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const first = await state();
  const uses = new Map();
  first.map.flat().forEach((cell) => { const id = Math.abs(cell) & 0xffff; uses.set(id, (uses.get(id) || 0) + 1); });
  console.log(`tiles ${first.tiles.length}, ${first.width}x${first.height}, picture ${first.pixels.length} rows; tiles used in more than one cell: ${[...uses.values()].filter((n) => n > 1).length}`);
  console.log('map shows the picture at first', same(mapPixels(first), first.pixels) ? 'yes' : 'NO');
  let fails = 0;
  let before = first;
  for (const [name, call, turn] of [['left to right', 'flipHorizontal', (p) => p.map((r) => [...r].reverse())], ['upside down', 'flipVertical', (p) => [...p].reverse()]]) {
    const ran = await evaluate(`(() => { const e = ${editorOf}; if (!e) return 'no editor'; e.${call}(); return 'ok'; })()`);
    await sleep(1200);
    const after = await state();
    const tilesKept = same(after.tiles, before.tiles);
    const turned = same(after.pixels, turn(before.pixels));
    const shows = same(mapPixels(after), after.pixels);
    const ok = ran === 'ok' && tilesKept && turned && shows;
    console.log(`flip ${name}: ${ok ? 'PASS' : 'FAIL'} (${ran}; tiles kept ${tilesKept}, picture turned ${turned}, map shows it ${shows}; ` +
      `${after.tiles.filter((t, i) => !same(t, before.tiles[i])).length} tiles changed)`);
    if (!ok) fails++;
    before = after;
  }
  console.log(fails ? `${fails} FAILED` : 'all PASS');
};
