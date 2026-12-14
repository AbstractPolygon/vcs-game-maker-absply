// Steps for cdp2c.cjs (APP=a production build served locally): the Console choice is hidden there. A fresh profile whose saved configuration
// says console 7800 (as a project from the development server would), then: whether the Options tab has a Console field and which sections
// it shows, the emulator, the panel's buttons, Update ROM's last log line, the canvas size, and Save ROM's menu (a 2600 build: .bin and .a26).
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false');
    localStorage.setItem('vcs-game-maker.configuration', JSON.stringify({console: '7800'})); }`});
  await send('Page.navigate', {url: APP + '#/configuration'});
  const buttonWith = (pattern) => `[...document.querySelectorAll('button')].find((b) => ${pattern}.test(b.textContent))`;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`!!${buttonWith('/update rom|rom up to date/i')}`)) break;
  }
  await sleep(2000);
  console.log('console field', await evaluate(`[...document.querySelectorAll('.v-select label')].some((l) => l.textContent.trim() === 'Console')`));
  console.log('options', await evaluate(`[...document.querySelectorAll('.option-section-header')].map((e) => e.textContent.trim()).join(' | ')`));
  console.log('emulator', JSON.stringify(await evaluate('window.gopher2600.getEmulatorInfo()')));
  console.log('panel buttons', await evaluate(`[...document.querySelectorAll('.panel-switches-row button')].map((b) => b.textContent.trim()).filter(Boolean).join(' | ')`));
  await evaluate(`${buttonWith('/update rom/i')}.click()`);
  for (let i = 0; i < 120; i++) {
    await sleep(1000);
    if (await evaluate(`!!${buttonWith('/rom up to date/i')} || /failed/i.test(document.body.innerText)`)) break;
  }
  await sleep(2000);
  console.log('log end', await evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error')].slice(-1).map((e) => e.textContent.trim()).join('')`));
  console.log('canvas', await evaluate(`(() => { const c = document.getElementById('gopher2600-screen') || window.gopher2600ScreenElement; return c.width + 'x' + c.height; })()`));
  console.log('emulator after build', JSON.stringify(await evaluate('window.gopher2600.getEmulatorInfo()')));
  await evaluate(`${buttonWith('/save rom/i')}.click()`);
  await sleep(800);
  console.log('save menu', await evaluate(`[...document.querySelectorAll('.v-menu__content .v-list-item__title')].map((e) => e.textContent.trim()).join(' | ')`));
};
