// Steps for cdp2c.cjs: the title screen's palettes apart from the project's (asked 2026-12-17). Opens VCSGM_PATH (titlecolors_7800.vcsgm,
// whose title sets P4C1 $1A), reads P1 and P4 on the Title, Sprites and Playfield tabs; sets the title's P1C1 to $46 on the Title tab
// and reads them again, the project's configuration too; the project's P2C1 set to $36 on the Sprites tab, the title keeps $14; after a
// reload of the page, the Title tab still shows its colors. The title stores all 24 colors once loaded (asked 2026-12-17).
// usage (from tests/browser): VCSGM_PATH=.../titlecolors_7800.vcsgm STEPS=./titlepalown7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1600, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  const PAL = `${ALL}.find((v) => v && v.$options.name === 'Palettes7800')`;
  const hex = (n) => '$' + n.toString(16).toUpperCase().padStart(2, '0');
  const read = async (tab) => {
    await send('Page.navigate', {url: APP + '#/' + tab});
    await sleep(5000);
    const rows = await evaluate(`(() => { const p = ${PAL}; return p ? p.rows.map((r) => r.palettes[1].concat(r.palettes[2], r.palettes[4])) : null; })()`);
    const config = await evaluate(`JSON.stringify((JSON.parse(localStorage.getItem('vcs-game-maker.configuration') || 'null') || {}).palettes7800 || null)`);
    console.log(tab, 'P1,P2,P4 shown:', rows ? rows.map((r) => r.map(hex).join(' ')).join(' / ') : 'no palettes', '| project palettes7800', config);
  };
  console.log('title storage on load', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.titleScreen')).palettes7800)`));
  await read('titlescreen');
  await read('player');
  await read('background');
  await send('Page.navigate', {url: APP + '#/titlescreen'});
  await sleep(5000);
  await evaluate(`(() => { const p = ${PAL}; p.setColor(p.rows[0], 1, 0, 0x46); })()`);
  await sleep(1000);
  console.log('title storage palettes7800', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.titleScreen')).palettes7800)`));
  await read('titlescreen');
  await read('player');
  await read('background');
  // (The project's P2C1 changed on the Sprites tab: the title keeps its copy.)
  await send('Page.navigate', {url: APP + '#/player'});
  await sleep(5000);
  await evaluate(`(() => { const p = ${PAL}; p.setColor(p.rows[0], 2, 0, 0x36); })()`);
  await sleep(1000);
  console.log('project P2C1 set to $36 on the Sprites tab');
  await read('player');
  await read('titlescreen');
  await send('Page.reload', {});
  await sleep(6000);
  await read('titlescreen');
  console.log('keys', await evaluate(`Object.keys(localStorage).join(' ')`));
};
