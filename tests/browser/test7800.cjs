// Steps for cdp2c.cjs: the second 7800 emulator, test7800 (asked 2026-12-24). Starts with the Emulator Settings' 7800 emulator set to
// test7800, loads VCSGM_PATH (a 7800 project, say projects/bg_7800.vcsgm), builds it and prints PASS or FAIL lines: test7800 runs and
// draws a picture; the Emulator Settings show the 7800 emulator, Cartridge type and Run the BIOS (and no palette); the ELF cartridge type
// fails to start the ROM and says so in the build log; Auto again draws; with the BIOS on a picture comes after the BIOS's start-up;
// JS7800 chosen again runs JS7800. SHOT=file.png saves the emulator's picture at the end of the test7800 part.
module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false');
    localStorage.setItem('vcs-game-maker.emulatorSettings', JSON.stringify({backend7800: 'test7800'})); }`});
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
  // How many pixels of the emulator's picture are not black, and its size.
  const picture = () => evaluate(`(() => { const c = window.gopher2600ScreenElement; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] || d[i + 1] || d[i + 2]) lit++; return c.width + 'x' + c.height + ' lit ' + lit; })()`);
  const lit = (text) => Number((/lit (\d+)/.exec(text) || [])[1] || 0);
  const backend = () => evaluate('window.gopher2600.getEmulatorInfo().backend');
  const settings = (change) => evaluate(`(() => { const s = JSON.parse(localStorage.getItem('vcs-game-maker.emulatorSettings') || '{}');
    const n = {...s, ...${JSON.stringify(change)}}; localStorage.setItem('vcs-game-maker.emulatorSettings', JSON.stringify(n));
    window.gopher2600.setEmulatorSettings(n); return 1; })()`);
  const log = () => evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error, .compile-log-warning')].map((e) => e.textContent.trim()).join('\\n')`);
  await sleep(3000);
  ok('test7800 runs', (await backend()) === 'test7800', await backend());
  let pic = await picture();
  ok('picture', lit(pic) > 500, pic);
  if (process.env.SHOT) {
    const fs = require('fs');
    const data = await evaluate(`window.gopher2600ScreenElement.toDataURL('image/png')`);
    fs.writeFileSync(process.env.SHOT, Buffer.from(data.split(',')[1], 'base64'));
  }
  // The Emulator Settings.
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('title') === 'Emulator Settings'); b.click(); return 1; })()`);
  await sleep(1000);
  const card = await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop(); return d ? d.innerText : ''; })()`);
  ok('settings: emulator', /Emulator\ntest7800/.test(card) && !/6502\.ts/.test(card), JSON.stringify(card.slice(0, 60)));
  ok('settings: cartridge type', /Cartridge type/.test(card) && /Auto \(from the \.a78 header\)/.test(card));
  ok('settings: BIOS', /Run the BIOS/.test(card));
  ok('settings: no palette', !/Palette/.test(card));
  await evaluate(`(() => { const d = [...document.querySelectorAll('.v-dialog--active')].pop(); const b = [...d.querySelectorAll('button')].find((x) => /close/i.test(x.textContent)); b.click(); return 1; })()`);
  await sleep(500);
  // A cartridge type the ROM is not.
  await settings({mapper7800: 'ELF'});
  await sleep(2000);
  const text = await log();
  ok('ELF refused in the log', /test7800 could not start the ROM/.test(text), JSON.stringify((text.match(/test7800 could not[^\n]*/) || [''])[0].slice(0, 120)));
  await settings({mapper7800: 'AUTO'});
  await sleep(2000);
  pic = await picture();
  ok('Auto again: picture', lit(pic) > 500, pic);
  // The BIOS: its start-up first (a few seconds), then the game.
  await settings({bios7800: true});
  await sleep(1500);
  const during = await picture();
  await sleep(6000);
  pic = await picture();
  ok('BIOS: picture after the start-up', lit(pic) > 500, `${during} then ${pic}`);
  await settings({bios7800: false});
  // JS7800 again.
  await settings({backend7800: 'js7800'});
  await sleep(3000);
  ok('JS7800 again', (await backend()) === 'js7800', await backend());
  pic = await picture();
  ok('JS7800 picture', lit(pic) > 500, pic);
  console.log('errors', await evaluate('(window.__errors || []).join(\' | \')'));
};
