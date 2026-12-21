// Steps for cdp2c.cjs: the emulator's debug info on a 7800 project (VCSGM_PATH, a .vcsgm with console 7800 and a list, list_7800 is one).
// Builds it, then checks the debug button and the variable chooser are there, that the chooser lists the project's variables (a list a
// byte at a time) and the blocks' ones, that a chosen variable shows in the overlay over the picture with the 7800's lines and cycles,
// and that the choice is kept. Needs tests/hooks/hook_7800.cjs on.
module.exports = async ({send, evaluate, sleep, APP}) => {
  let failures = 0;
  const check = (ok, text) => {
    console.log((ok ? 'PASS ' : 'FAIL ') + text);
    if (!ok) failures++;
  };
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  await evaluate('sessionStorage.removeItem(\'vcsgm-last-loaded-rom\'); window.__vcs7800 = null');
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    if (await evaluate('!!window.__vcs7800 || /failed|Error while/i.test(document.body.innerText)')) break;
  }
  await sleep(1000);
  check(await evaluate('!!window.__vcs7800'), 'the project built');

  check(await evaluate('!!document.querySelector(\'.emulator-debug-btn\')'), 'the debug button is there');
  const chooser = '[...document.querySelectorAll(\'.emulator-flat-icon-btn\')].find((b) => /Choose which variables/.test(b.title))';
  check(await evaluate(`!!${chooser}`), 'the variable chooser is there');
  await evaluate(`${chooser}.click()`);
  await sleep(800);
  const groups = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('.debug-settings-group')].map((g) => ({
    title: g.querySelector('.debug-settings-group-title').textContent.trim(),
    names: [...g.querySelectorAll('.debug-settings-checkbox label')].map((l) => l.textContent.trim())})))`));
  console.log('groups', JSON.stringify(groups));
  const user = groups.find((g) => g.title === 'Your variables');
  const block = groups.find((g) => g.title === 'Required by blocks');
  check(user && user.names.length > 0, `the project's variables are listed (${user ? user.names.length : 0})`);
  check(user && user.names.includes('nums[0]') && user.names.includes('nums[1]') && !user.names.some((name) => name.startsWith('_list_')), 'a list a byte at a time, by the project\'s name for it');
  check(block && block.names.includes('_frame'), 'the blocks\' variables are listed (_frame)');
  check(await evaluate('/Atari 7800 emulator/.test(document.querySelector(\'.debug-settings-text\').textContent)'), 'the note names the 7800 emulator');

  // Choose _frame (it counts up a frame at a time) and the first of the project's variables.
  const pick = ['_frame', user.names[0]];
  for (const name of pick) {
    await evaluate(`(() => { const box = [...document.querySelectorAll('.debug-settings-checkbox')].find((c) => c.querySelector('label').textContent.trim() === ${JSON.stringify(name)});
      box.querySelector('input').click(); return 1; })()`);
    await sleep(300);
  }
  const chosen = JSON.parse(await evaluate('JSON.stringify((JSON.parse(localStorage.getItem(\'vcs-game-maker.emulatorSettings\') || \'{}\').debugVariables) || [])'));
  check(pick.every((name) => chosen.includes(name)), `the choice is kept (${chosen.join(', ')})`);
  await evaluate('[...document.querySelectorAll(\'.v-dialog--active button\')].find((b) => /close/i.test(b.textContent)).click()');
  await sleep(500);

  // The overlay.
  if (!await evaluate('document.querySelector(\'.emulator-debug-btn\').classList.contains(\'emulator-debug-btn-on\')')) {
    await evaluate('document.querySelector(\'.emulator-debug-btn\').click()');
  }
  let text = '';
  for (let i = 0; i < 20 && !text; i++) {
    await sleep(500);
    text = await evaluate('(document.querySelector(\'.emulator-debug-overlay\') || {}).innerText || \'\'');
  }
  console.log('overlay', JSON.stringify(text));
  check(/PC \$[0-9A-F]{4}/.test(text), 'the registers show');
  check(/Scanlines 263\b/.test(text), 'the 7800\'s lines show');
  check(/CPU busy \d+ of 29851 cycles\/frame/.test(text), 'the CPU time shows');
  check(/Maria DMA \d+ cycles\/frame/.test(text), 'Maria\'s DMA shows');
  check(pick.every((name) => text.includes(name)), 'the chosen variables show');
  const frameValue = async () => {
    const t = await evaluate('(document.querySelector(\'.emulator-debug-overlay\') || {}).innerText || \'\'');
    const m = /_frame\s+(\d+)/.exec(t);
    return m ? Number(m[1]) : null;
  };
  const first = await frameValue();
  await sleep(1500);
  const second = await frameValue();
  check(first !== null && second !== null && second !== first, `_frame counts (${first}, then ${second})`);
  // Turned off again (as the test found it).
  await evaluate('document.querySelector(\'.emulator-debug-btn\').click()');
  await sleep(300);
  check(await evaluate('!document.querySelector(\'.emulator-debug-overlay\')'), 'the overlay goes with the button');
  console.log('errors', await evaluate('(window.__errors || []).join(\' | \')'));
  console.log(failures ? `${failures} FAILED` : 'ALL PASS');
};
