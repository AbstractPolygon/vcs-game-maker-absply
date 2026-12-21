// Steps for cdp2c.cjs: the old title graphics made into pictures on the second console and back (asked 2026-12-20, "yes do all 3"; see
// utils/title-pictures-7800.js). title_7800.vcsgm (tests/projects/mktitle7800.cjs): its 48x1, 48x2 and 96x2 cards are Picture cards
// (same ids, in the page's order, the card kept on them) and their pictures are on the Pictures tab; the console set to the 2600 gives the
// cards back (each with its picture's id), and set to the second console again makes the same pictures (no new ones). The pictures taken
// away (as a project opened after its title puts its pictures in) are made again under the same ids.
// usage (from tests/browser): VCSGM_PATH=.../title_7800.vcsgm STEPS=./titleconvert7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  let failed = 0;
  const ok = (name, pass, detail) => {
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  };
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1400, deviceScaleFactor: 1, mobile: false});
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
  const cards = `(() => { const t = JSON.parse(localStorage.getItem('vcs-game-maker.titleScreen')); return t.screens.map((s) => s.cards
    .map((c) => c.type + ':' + c.id + (c.pictureId !== undefined ? '>' + c.pictureId : '') + (c.picture7800Id !== undefined ? '<' + c.picture7800Id : '') +
      (c.card2600 ? '+' : '')).join(' ')).join(' / '); })()`;
  const pictures = `(() => { const p = JSON.parse(localStorage.getItem('vcs-game-maker.pictures7800') || 'null'); return p ? p.pictures.map((x) => x.id).join(',') : ''; })()`;
  // (The Project tab's component, found from the root down: its storages are assignable as the import assigns them.)
  const app = `(() => { const walk = (vm) => (vm.picturesStorage !== undefined && vm.configurationStorage !== undefined ? vm : vm.$children.map(walk).find(Boolean)); return walk([...document.querySelectorAll('*')].map((el) => el.__vue__).find(Boolean).$root); })()`;
  const setConsole = async (value) => {
    await evaluate(`(() => { const vm = ${app}; vm.configurationStorage = {...vm.configurationStorage, console: ${JSON.stringify(value)}}; return 1; })()`);
    await sleep(1500);
  };
  const first = await evaluate(cards);
  const pics = await evaluate(pictures);
  console.log('second console:', first, '| pictures', pics);
  ok('cards are pictures, originals kept', !/48x|96x/.test(first) && (first.match(/\+/g) || []).length === 5, first);
  ok('5 pictures', pics.split(',').length === 5, pics);
  const consoleValue = await evaluate(`${app}.configurationStorage.console`);
  await setConsole('2600');
  const back = await evaluate(cards);
  console.log('2600:', back);
  ok('cards back on the 2600', (back.match(/48x1|48x2|96x2/g) || []).length === 5 && !/picture/.test(back) && (back.match(/</g) || []).length === 5, back);
  await setConsole(consoleValue);
  const again = await evaluate(cards);
  ok('same pictures again', again === first && (await evaluate(pictures)) === pics, `${again} | ${await evaluate(pictures)}`);
  // (The pictures taken away: made again under the same ids.)
  await evaluate(`(() => { const vm = ${app}; vm.picturesStorage = null; return 1; })()`);
  await sleep(1500);
  ok('lost pictures made again', (await evaluate(pictures)) === pics && (await evaluate(cards)) === first, `${await evaluate(pictures)} ${await evaluate(cards)}`);
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
