// Steps for cdp2c.cjs: the palette cards of a 7800 project (components/Palettes7800.vue) on the Playfield tab: with status bands on
// (bands_7800.vcsgm, tests/projects/mkbands7800.cjs) the rows Sprite area, Top band and Bottom band; the map's top row drawn in the top
// band's palettes (a cell's color in it and under it); a color changed in a row (the
// component's setColor, as the color picker calls it), then the toolbar's Undo and Redo, printing the stored palettes after each. Then the
// Options tab's band lists (their choices).
// With PERBG set (bandsbg_7800.vcsgm), background 2's card: its band selects, its band palettes, their Undo and Redo, and a band set on
// background 1's card and undone.
// usage (from tests/browser): [PERBG=1] VCSGM_PATH=.../bands_7800.vcsgm STEPS=./palundo7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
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
    await sleep(1000);
    if (await evaluate(`document.querySelectorAll('.palettes-7800-root').length`)) break;
  }
  await sleep(1000);
  console.log('rows:', await evaluate(`[...document.querySelectorAll('.palettes-7800-row')].map((r) => ((r.querySelector('.palettes-7800-band-label') || {}).textContent || '(none)') + ' ' + r.querySelectorAll('.palette-7800').length).join(', ')`));
  // (Each map's cells (0, 0), in the top band, (0, 5), below it, and (0, last row): tile 1, palette 0; the top band's palette 0 is red,
  // bandsbg_7800's background 2 has no top band and a bottom band of 2 zones whose palette 0 is green.)
  const cells = () => evaluate(`(() => {
    const maps = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds.map((b) => b.map7800);
    return [...document.querySelectorAll('.tile-map-canvas')].map((c, i) => {
      const map = maps[i];
      const ctx = c.getContext('2d');
      const at = (x, y) => '#' + [...ctx.getImageData(Math.floor(c.width / map.width * (x + 0.5)), Math.floor(c.height / map.height * (y + 0.5)), 1, 1).data.slice(0, 3)]
        .map((n) => n.toString(16).padStart(2, '0')).join('');
      return 'map ' + (i + 1) + ': 0,0 ' + at(0, 0) + ' 0,5 ' + at(0, 5) + ' 0,' + (map.height - 1) + ' ' + at(0, map.height - 1);
    }).join('; ');
  })()`);
  console.log('map cells:', await cells());
  const stored = () => evaluate(`(() => { const c = JSON.parse(localStorage.getItem('vcs-game-maker.configuration')); return JSON.stringify([c.palettes7800 && c.palettes7800[1], c.topBandPalettes7800 && c.topBandPalettes7800[1]]); })()`);
  const set = (field, palette, c, byte) => evaluate(`(() => { const vm = document.querySelector('.palettes-7800-root').__vue__;
    vm.setColor(vm.rows.find((row) => row.field === '${field}'), ${palette}, ${c}, ${byte}); return 1; })()`);
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}') && !x.disabled); if (b) b.click(); return !!b; })()`);
  console.log('before', await stored());
  await set('palettes7800', 1, 0, 0x26);
  await sleep(900);
  await set('topBandPalettes7800', 1, 2, 0x96);
  await sleep(900);
  console.log('after 2 changes', await stored());
  console.log('undo', await tool('Undo'));
  await sleep(500);
  console.log('after undo', await stored());
  console.log('undo', await tool('Undo'));
  await sleep(500);
  console.log('after 2nd undo', await stored());
  console.log('redo', await tool('Redo'));
  await sleep(500);
  console.log('after redo', await stored());
  if (process.env.PERBG) {
    // (bandsbg_7800: background 2's card selected, its band selects, a color of its bottom band changed, undone and redone.)
    const rows = () => evaluate(`[...document.querySelectorAll('.palettes-7800-row')].map((r) => (r.querySelector('.palettes-7800-band-label') || {}).textContent || '(none)').join(', ')`);
    const bg2 = () => evaluate(`JSON.stringify((({bands7800, bottomBandPalettes7800}) => ({bands7800, p0: bottomBandPalettes7800 && bottomBandPalettes7800[0]}))(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[1]))`);
    console.log('band selects:', await evaluate(`[...document.querySelectorAll('.background-card')].map((card) => [...card.querySelectorAll('.map-7800-band')].map((s) => (s.querySelector('.v-select__selection') || {}).textContent.trim()).join(' / ')).join('; ')`));
    await evaluate(`(() => { document.querySelectorAll('.background-card')[1].click(); return 1; })()`);
    await sleep(700);
    console.log('rows with background 2:', await rows());
    console.log('bg2 before', await bg2());
    await set('bottomBandPalettes7800', 0, 1, 0x1A);
    await sleep(900);
    console.log('bg2 after change', await bg2());
    console.log('map cells after change:', await cells());
    console.log('undo', await tool('Undo'));
    await sleep(500);
    console.log('bg2 after undo', await bg2());
    console.log('redo', await tool('Redo'));
    await sleep(500);
    console.log('bg2 after redo', await bg2());
    // (Background 1's bottom band set to 1 zone on its card, then undone.)
    await evaluate(`(() => { document.querySelector('.background-7800').__vue__.handleSetBand(document.querySelector('.background-7800').__vue__.backgrounds[0], 'bottom', 1); return 1; })()`);
    await sleep(700);
    console.log('bg1 bands after set', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].bands7800 || null)`));
    console.log('undo', await tool('Undo'));
    await sleep(500);
    console.log('bg1 bands after undo', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].bands7800 || null)`));
  }
  // (A new background's map: 20 tiles across and 12 down, then undone.)
  await evaluate(`(() => { document.querySelector('.background-7800').__vue__.handleAddMap(); return 1; })()`);
  await sleep(700);
  console.log('new map:', await evaluate(`(() => { const list = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds; const m = list[list.length - 1].map7800; return list.length + ' backgrounds, last ' + m.width + 'x' + m.height; })()`));
  console.log('undo', await tool('Undo'));
  await sleep(500);
  console.log('backgrounds after undo:', await evaluate(`JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds.length`));
  await evaluate(`location.hash = '#/configuration'`);
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    if (await evaluate(`[...document.querySelectorAll('label')].some((l) => /status band/i.test(l.textContent))`)) break;
  }
  // (The section starts folded in a new browser: opened.)
  await evaluate(`(() => { const h = [...document.querySelectorAll('.option-section-header')].find((x) => /Atari 7800 Options/.test(x.textContent)); if (h && ![...document.querySelectorAll('label')].some((l) => /status band/i.test(l.textContent))) h.click(); return 1; })()`);
  await sleep(1000);
  console.log('options:', await evaluate(`[...document.querySelectorAll('.v-select')].filter((s) => /status band/i.test((s.querySelector('label') || {}).textContent || '')).map((s) => s.querySelector('label').textContent + '=' + (s.querySelector('.v-select__selection') || {}).textContent).join(', ')`));
};
