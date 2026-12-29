// Steps for cdp2c.cjs: the app's second console colors follow the 7800 emulator's palette (asked 2026-12-27). Loads VCSGM_PATH (a 7800
// project, say projects/bg_7800.vcsgm), builds it, and reads the colors of the Playfield tab's palette swatches: at first all of
// ProSystem's palette; after Palette set to Hot (dark) in the Emulator Settings all of that palette's and not the same as before, and the
// ROM out of date; after the 7800 emulator set to test7800 all of test7800's palette; back to JS7800 and ProSystem default, the first ones;
// Hot (dark) again and the page loaded again, Hot (dark)'s.
const fs = require('fs');
const path = require('path');

const data = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'utils', 'palettes-7800-data.js'), 'utf8');
const listAt = (start) => (data.slice(start).match(/'[0-9a-f]{6}'/g) || []).slice(0, 256).map((s) => s.slice(1, 7));
const js7800At = (index) => listAt(data.indexOf('JS7800_PALETTES') + [...data.matchAll(/\n {2}\[\n/g)][index].index -
  data.indexOf('JS7800_PALETTES'));
const PROSYSTEM = new Set(js7800At(0));
const HOT_DARK = new Set(js7800At(3));
const TEST7800 = new Set(listAt(data.indexOf('TEST7800_PALETTE')));

module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false});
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
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /update rom/i.test(x.textContent)); if (b) b.click(); return 1; })()`);
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /rom up to date/i.test(b.textContent))`)) break;
  }
  await evaluate(`location.hash = '#/background'`);
  await sleep(3000);
  // The colors of the swatches in the main view, "rrggbb".
  const swatches = async () => (await evaluate(`[...document.querySelectorAll('.app-main [style*="background-color"]')]
    .map((e) => e.style.backgroundColor).filter((c) => /^rgb\\(/.test(c))`)).map((c) => c.match(/\d+/g).slice(0, 3)
      .map((n) => Number(n).toString(16).padStart(2, '0')).join(''));
  const all = (colors, set) => colors.length > 0 && colors.every((c) => set.has(c));
  const pick = async (label, item) => {
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('title') === 'Emulator Settings'); b.click(); return 1; })()`);
    await sleep(1000);
    await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop();
      const s = [...d.querySelectorAll('.v-select')].find((x) => x.innerText.split('\\n')[0] === ${JSON.stringify(label)}); s.querySelector('.v-select__slot').click(); return 1; })()`);
    await sleep(800);
    const r = await evaluate(`(() => { const items = [...document.querySelectorAll('.menuable__content__active .v-list-item')];
      const t = items.find((x) => x.innerText.trim() === ${JSON.stringify(item)}); if (!t) return items.map((x) => x.innerText).join('|'); t.click(); return 'clicked'; })()`);
    await sleep(800);
    await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop(); const b = [...d.querySelectorAll('button')].find((x) => /close/i.test(x.textContent)); b.click(); return 1; })()`);
    await sleep(2500);
    return r;
  };
  const romOutdated = () => evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom/i.test(b.textContent))`);
  const first = await swatches();
  ok('ProSystem colors at first', all(first, PROSYSTEM), `${first.length} swatches, ${new Set(first).size} colors`);
  ok('ROM up to date', !(await romOutdated()));
  ok('picked Hot (dark)', (await pick('Palette', 'Hot (dark)')) === 'clicked');
  const hot = await swatches();
  ok('Hot (dark) colors', all(hot, HOT_DARK) && hot.join() !== first.join(), `${hot.length} swatches, e.g. ${first[1]} -> ${hot[1]}`);
  ok('ROM out of date after the change', await romOutdated());
  ok('picked test7800', (await pick('Emulator', 'test7800 (jetsetilly, WebAssembly)')) === 'clicked');
  const t78 = await swatches();
  ok('test7800 colors', all(t78, TEST7800) && t78.join() !== first.join(), `e.g. ${first[1]} -> ${t78[1]}`);
  await pick('Emulator', 'JS7800 (ProSystem)');
  ok('picked ProSystem default', (await pick('Palette', 'ProSystem default')) === 'clicked');
  const back = await swatches();
  ok('ProSystem colors again', back.join() === first.join(), `${back.length} swatches`);
  // Hot (dark) again, and the page loaded again: the colors come back from the settings at start.
  await pick('Palette', 'Hot (dark)');
  await send('Page.reload', {});
  await sleep(12000);
  await evaluate(`location.hash = '#/background'`);
  await sleep(3000);
  const reloaded = await swatches();
  ok('Hot (dark) colors after a reload', all(reloaded, HOT_DARK) && reloaded.join() === hot.join(), `${reloaded.length} swatches`);
};
