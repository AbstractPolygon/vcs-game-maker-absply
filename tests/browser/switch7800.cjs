// Steps for cdp2c.cjs: switching the Console option (Options tab) between the Atari 2600 and the Atari 7800 and back, with a build on each.
// A fresh profile (the default project, a 2600 one); for each console it prints which emulator runs, whether a built ROM is kept (Save ROM
// enabled), the Kernel select and 7800 section shown, the panel's buttons (Color/B&W, or Pause on the 7800), the build log's last line, and how many pixels of the canvas are not black.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/configuration'});
  const buttonWith = (pattern) => `[...document.querySelectorAll('button')].find((b) => ${pattern}.test(b.textContent))`;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`!!${buttonWith('/update rom|rom up to date/i')}`)) break;
  }
  await sleep(2000);
  const lit = `(() => {
    const c = document.getElementById('gopher2600-screen') || window.gopher2600ScreenElement;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 30) n++;
    return c.width + 'x' + c.height + ' lit ' + n;
  })()`;
  const state = async (title) => {
    console.log(`-- ${title}`);
    console.log('emulator', JSON.stringify(await evaluate('window.gopher2600.getEmulatorInfo()')));
    console.log('save rom enabled', await evaluate(`!${buttonWith('/save rom/i')}.disabled`));
    console.log('options', await evaluate(`[...document.querySelectorAll('.option-section-header')].map((e) => e.textContent.trim()).join(' | ')`));
    console.log('picture', await evaluate(lit));
    console.log('panel buttons', await evaluate(`[...document.querySelectorAll('.panel-switches-row button')].map((b) => b.textContent.trim()).filter(Boolean).join(' | ')`));
  };
  const build = async () => {
    await evaluate(`${buttonWith('/update rom/i')}.click()`);
    for (let i = 0; i < 120; i++) {
      await sleep(1000);
      if (await evaluate(`!!${buttonWith('/rom up to date/i')} || /failed/i.test(document.body.innerText)`)) break;
    }
    await sleep(3000);
    console.log('log end', await evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error')].slice(-1).map((e) => e.textContent.trim()).join('')`));
  };
  const setConsole = (value) => evaluate(`(() => { try {
    // (An element's __vue__ is the innermost component on it, after a re-render the card of the tab: its parents are searched too.)
    const chain = (v) => (v ? [v, ...chain(v.$parent)] : []);
    const vm = [...document.querySelectorAll('*')].flatMap((e) => chain(e.__vue__)).find((v) => v.consoleOptions);
    vm.consoleChoice = '${value}';
    return vm.consoleChoice;
  } catch (e) { return 'ERROR ' + e.stack; } })()`);
  await state('start (2600)');
  await build();
  await state('2600 built');
  console.log('set', await setConsole('7800'));
  await sleep(3000);
  await state('7800 chosen');
  await build();
  await state('7800 built');
  console.log('set', await setConsole('2600'));
  await sleep(3000);
  await state('2600 chosen again');
  await build();
  await state('2600 built again');
  console.log('saved console', await evaluate(`JSON.parse(localStorage.getItem('vcs-game-maker.configuration')).console`));
};
