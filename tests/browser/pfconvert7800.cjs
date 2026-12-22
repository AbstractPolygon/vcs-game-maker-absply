// Steps for cdp2c.cjs: the backgrounds turned into the other console's form on the Console switch (asked 2026-12-21; utils/playfield-convert.js).
// Loads the project VCSGM (an absolute path, a 2600 project), switches the Console to the Atari 7800 on the Options tab, and checks every
// background's map against its playfield (cell x, y has the one-color tile where pixel x, y is lit, none elsewhere); then draws a tile
// into background 1's map at a cell, switches back to the 2600 and checks that the playfield is the map (that cell lit too). Prints PASS
// or FAIL lines.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(1500);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM]});
  await sleep(5000);
  await send('Page.navigate', {url: APP + '#/configuration'});
  await sleep(4000);
  const pick = (choice) => evaluate(`(() => { try {
    const chain = (v) => (v ? [v, ...chain(v.$parent)] : []);
    const vm = [...document.querySelectorAll('*')].flatMap((e) => chain(e.__vue__)).find((v) => v.consoleOptions);
    vm.consoleChoice = '${choice}';
    return vm.consoleChoice;
  } catch (e) { return 'ERROR ' + e.stack; } })()`);
  const read = () => evaluate(`localStorage.getItem('vcs-game-maker.backgrounds')`).then((text) => JSON.parse(text));
  const before = await read();
  console.log('switch', await pick('7800'));
  await sleep(3000);
  const after = await read();
  const oneColor = (tile) => {
    const p = tile.pixels.flat(); return p[0] > 0 && p.every((v) => v === p[0]);
  };
  const tileIds = new Set(after.tiles7800.filter(oneColor).map((tile) => tile.id));
  let ok = true;
  after.backgrounds.forEach((background, i) => {
    const pixels = before.backgrounds[i].pixels;
    const map = background.map7800;
    let bad = 0;
    pixels.forEach((row, y) => row.forEach((pixel, x) => {
      const cell = ((map.cells[y] || [])[x]) || 0;
      if (Number(pixel) ? !tileIds.has(cell) : cell !== 0) bad++;
    }));
    const extra = map.cells.some((row, y) => row.some((cell, x) => cell && !Number((pixels[y] || [])[x])));
    console.log(bad || extra ? 'FAIL' : 'PASS', `background ${background.id}: map ${map.width}x${map.height} from ${pixels[0].length}x${pixels.length}, ${bad} cells off${extra ? ', cells past the playfield' : ''}`);
    if (bad || extra) ok = false;
  });
  // (A tile put into background 1's map at cell 3, 2, then back to the 2600.)
  await evaluate(`(() => { const d = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')); const id = d.tiles7800[0].id;
    d.backgrounds[0].map7800.cells[2][3] = id; localStorage.setItem('vcs-game-maker.backgrounds', JSON.stringify(d)); return 1; })()`);
  await evaluate('location.reload()');
  await sleep(6000);
  await send('Page.navigate', {url: APP + '#/configuration'});
  await sleep(3000);
  const mid = await read();
  console.log('switch', await pick('2600'));
  await sleep(3000);
  const back = await read();
  back.backgrounds.forEach((background, i) => {
    const map = mid.backgrounds[i].map7800;
    let bad = 0;
    background.pixels.forEach((row, y) => row.forEach((pixel, x) => {
      if (!!Number(pixel) !== !!((map.cells[y] || [])[x])) bad++;
    }));
    const lit = background.pixels[2] && Number(background.pixels[2][3]);
    console.log(bad || (i === 0 && !lit) ? 'FAIL' : 'PASS', `background ${background.id}: playfield ${background.pixels[0].length}x${background.pixels.length}, ${bad} pixels off${i === 0 ? `, pixel 3,2 ${lit ? 'lit' : 'not lit'}` : ''}`);
    if (bad || (i === 0 && !lit)) ok = false;
  });
  console.log(ok ? 'ALL PASS' : 'SOME FAIL');
};
