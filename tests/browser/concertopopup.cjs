// Steps for cdp2c.cjs: the cart popup by the emulator (asked 2026-12-23: Concerto cart support for Atari 7800 projects, as the Harmony
// Cart has). Loads VCSGM_PATH, builds it, opens the popup and prints PASS or FAIL lines. For an Atari 7800 project (say
// projects/bg_7800.vcsgm): the title is Concerto Cart, there is no Developer Mode / SD card / BIOS choice, the file is <rom name>.a78,
// and autorom.a78 for the single game choice, with Save to SD card on. For a 2600 project (KIND=2600): the Harmony Cart popup as before.
// (Page errors show as cdp2c.cjs's PAGE EXCEPTION lines.)
module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  const is7800 = process.env.KIND !== '2600';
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
  await sleep(1000);
  const opened = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Concerto|Harmony) Cart:/.test(x.getAttribute('title') || ''));
    if (!b) return ''; b.click(); return b.getAttribute('title'); })()`);
  ok('popup button', is7800 ? /^Concerto Cart/.test(opened) : /^Harmony Cart/.test(opened), opened);
  await sleep(1000);
  const card = () => evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop(); return d ? d.innerText : ''; })()`);
  let text = await card();
  ok('title', text.startsWith(is7800 ? 'Concerto Cart' : 'Harmony Cart'), JSON.stringify(text.slice(0, 40)));
  ok('modes', is7800 ? !/Developer Mode/.test(text) : /Developer Mode/.test(text));
  if (is7800) {
    const file = (text.match(/File:\s*(\S+)/) || [])[1] || '';
    ok('file name', /\.a78$/.test(file) && file !== 'autorom.a78', file);
    const save = await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop();
      const b = [...d.querySelectorAll('button')].find((x) => /save to sd card/i.test(x.textContent)); return b ? String(b.disabled) : 'none'; })()`);
    ok('save enabled', save === 'false', save);
    await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop();
      const l = [...d.querySelectorAll('label')].find((x) => /^Single game/.test(x.textContent)); l.click(); return 1; })()`);
    await sleep(500);
    text = await card();
    ok('single game file', /File:\s*autorom\.a78/.test(text), (text.match(/File:\s*(\S+)/) || [])[1]);
    ok('no problem shown', !/holds 512K|no built ROM/.test(text));
  }
};
