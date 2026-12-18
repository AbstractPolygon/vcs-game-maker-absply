// The Pictures tab of the second console (asked 2026-12-17). Loads VCSGM_PATH (tests/projects/pictures_7800.vcsgm) and checks: the
// Pictures tab button shows (not for a 2600 project: run with a 2600 one and EXPECT_TAB=0), the tab draws a card for each picture with
// its pixel editor, the stored pictures came back from the file (sizes and the pixels' values), Add picture makes a third, a format
// change to 160B halves nothing and keeps the values, and the pictures survive a reload. Prints PASS or FAIL lines.
module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  const expectTab = process.env.EXPECT_TAB !== '0';
  const tabShown = await evaluate("!!document.querySelector('.top-toolbar .pictures-item')");
  ok('tab button', tabShown === expectTab, `shown ${tabShown}`);
  if (!expectTab) return;
  const stored = () => evaluate("(() => { const p = JSON.parse(localStorage.getItem('vcs-game-maker.pictures7800') || 'null'); return p && p.pictures.map((x) => ({id: x.id, w: x.pixels[0].length, h: x.pixels.length, f: x.format7800, sum: x.pixels.flat().reduce((a, b) => a + b, 0), max: Math.max(...x.pixels.flat())})); })()");
  const loaded = await stored();
  ok('loaded', loaded && loaded.length === 2 && loaded[0].w === 160 && loaded[0].h === 40 && loaded[1].w === 64 && loaded[1].h === 144 && loaded[1].max === 12, JSON.stringify(loaded));
  await send('Page.navigate', {url: APP + '#/pictures'});
  await sleep(4000);
  const cards = await evaluate("document.querySelectorAll('.picture-card').length");
  const canvases = await evaluate("[...document.querySelectorAll('.picture-card')].map((card) => card.querySelectorAll('canvas').length)");
  ok('cards', cards === 2, `cards ${cards} canvases ${JSON.stringify(canvases)}`);
  await evaluate("[...document.querySelectorAll('button')].find((b) => /Add picture/.test(b.textContent)).click()");
  await sleep(1500);
  const added = await stored();
  ok('add', added.length === 3 && added[2].id === 3 && added[2].w === 32 && added[2].h === 16, JSON.stringify(added[2]));
  // (The first picture's format to 160B through the component: its values 1 to 3 stay, its width stays 160.)
  await evaluate("(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); const vm = out.find((x) => x && x.handleSetFormat && x.state && x.state.pictures); vm.handleSetFormat(vm.state.pictures[0], '160B'); })()");
  await sleep(1000);
  const changed = await stored();
  ok('format', changed[0].f === '160B' && changed[0].w === 160 && changed[0].sum === loaded[0].sum, JSON.stringify(changed[0]));
  await send('Page.reload', {});
  await sleep(6000);
  const reloaded = await stored();
  ok('reload', JSON.stringify(reloaded) === JSON.stringify(changed), JSON.stringify(reloaded));
  const cardsAfter = await evaluate("document.querySelectorAll('.picture-card').length");
  ok('cards after reload', cardsAfter === 3, `${cardsAfter}`);
};
