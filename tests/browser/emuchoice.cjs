// Steps for cdp2c.cjs: the Emulator Settings show the emulators of the console set in the Options tab (asked 2026-12-27). P2600 (a 2600
// project) and P7800 (a 7800 one) are loaded in turn: with the 2600 one the dialog has only 6502.ts and gopher2600; with the 7800 one,
// before it is built, only JS7800 and test7800; test7800 picked there is saved, and the build then runs on it with its options.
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
  const load = async (path) => {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [path]});
    await sleep(4000);
  };
  const card = () => evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop(); return d ? d.innerText : ''; })()`);
  const openDialog = async () => {
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('title') === 'Emulator Settings'); b.click(); return 1; })()`);
    await sleep(1000);
  };
  const close = async () => {
    await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop(); const b = [...d.querySelectorAll('button')].find((x) => /close/i.test(x.textContent)); b.click(); return 1; })()`);
    await sleep(500);
  };
  const choices = () => evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop();
    return [...d.querySelectorAll('.v-select')].filter((x) => /^Emulator\\n/.test(x.innerText)).map((x) => x.innerText.split('\\n')[1]).join(' + '); })()`);
  const backend = () => evaluate('window.gopher2600.getEmulatorInfo().backend');
  await load(process.env.P2600);
  await openDialog();
  let text = await card();
  ok('2600 project: 2600 emulators only', (await choices()) === '6502.ts (fast, screen effects)' && !/JS7800|test7800/.test(text), await choices());
  ok('2600 project: TV signal', /TV signal/.test(text));
  await close();
  await load(process.env.P7800);
  await openDialog();
  text = await card();
  ok('7800 project, not built: 7800 emulators only', (await choices()) === 'JS7800 (ProSystem)' && !/6502\.ts|gopher2600 \(/.test(text), await choices());
  ok('7800 project: no TV signal', !/TV signal/.test(text));
  // Open the emulator dropdown and click test7800.
  await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop();
    const s = [...d.querySelectorAll('.v-select')].find((x) => /^Emulator\\n/.test(x.innerText)); s.querySelector('.v-select__slot').click(); return 1; })()`);
  await sleep(800);
  const picked = await evaluate(`(() => { const items = [...document.querySelectorAll('.menuable__content__active .v-list-item')];
    const t = items.find((x) => /test7800/.test(x.innerText)); if (!t) return items.map((x) => x.innerText).join('|'); t.click(); return 'clicked'; })()`);
  await sleep(800);
  ok('picked test7800', picked === 'clicked', picked);
  const saved = await evaluate(`JSON.parse(localStorage.getItem('vcs-game-maker.emulatorSettings') || '{}').backend7800`);
  ok('saved', saved === 'test7800', saved);
  text = await card();
  ok('test7800 options', /Cartridge type/.test(text) && /Run the BIOS/.test(text) && !/Palette/.test(text));
  await close();
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /update rom/i.test(x.textContent)); if (b) b.click(); return 1; })()`);
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(3000);
  ok('7800 project runs test7800', (await backend()) === 'test7800', await backend());
  await load(process.env.P2600);
  await openDialog();
  ok('2600 project again: 2600 emulators only', (await choices()) === '6502.ts (fast, screen effects)', await choices());
  await close();
};
