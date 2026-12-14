// Steps for cdp2c.cjs: the Atari 7800 build (hooks/rom-7800.js) and emulator (public/js7800). A fresh profile with the Console option on
// 7800 (and the options in OPTIONS7800, a JSON object, if set), then:
// - Update ROM, and the build log it makes;
// - which emulator runs (window.gopher2600.getEmulatorInfo) and the canvas: its size, CSS box, and the box of the pixels that are not black (none
//   since 2026-12-13: the program has no sprites yet; the joystick and the Pause button are checked by RAM, tests/projects/gen_7800.vcsgm with
//   tests/js7800/ramwatch.cjs);
// - the panel's buttons, and the Input Mapping dialog's Fire buttons (Fire 2, the second button, only on a 7800 project);
// - Save ROM's menu items, and the page's errors.
module.exports = async ({send, evaluate, sleep, APP}) => {
  const config = {console: '7800', ...JSON.parse(process.env.OPTIONS7800 || '{}')};
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false');
    localStorage.setItem('vcs-game-maker.configuration', ${JSON.stringify(JSON.stringify(config))}); }`});
  await send('Page.navigate', {url: APP + '#/'});
  const buttonWith = (pattern) => `[...document.querySelectorAll('button')].find((b) => ${pattern}.test(b.textContent))`;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`!!${buttonWith('/update rom|rom up to date/i')}`)) break;
  }
  await sleep(2000);
  console.log('emulator before build', JSON.stringify(await evaluate('window.gopher2600.getEmulatorInfo()')));
  await evaluate(`${buttonWith('/update rom/i')}.click()`);
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (await evaluate(`/Built a|failed/i.test(document.body.innerText)`)) break;
  }
  await sleep(2500);
  console.log('-- build log');
  console.log(await evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error')].map((e) => e.textContent.trim()).join('\\n')`));
  console.log('-- error', await evaluate(`(document.querySelector('.error-message, pre') || {}).textContent || ''`));
  console.log('emulator after build', JSON.stringify(await evaluate('window.gopher2600.getEmulatorInfo()')));
  const picture = `(() => {
    const c = document.getElementById('gopher2600-screen') || window.gopher2600ScreenElement;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (d[i] + d[i + 1] + d[i + 2] > 30) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    return c.width + 'x' + c.height + ' css ' + c.style.width + ' x ' + c.style.height + ' lit ' + n + ' box ' + [x0, y0, x1, y1].join(',');
  })()`;
  console.log('picture', await evaluate(picture));
  // The panel's Pause button (the Color/B&W switch's place).
  console.log('panel buttons', await evaluate(`[...document.querySelectorAll('.panel-switches-row button')].map((b) => b.textContent.trim()).filter(Boolean).join(' | ')`));
  await evaluate(`(() => { const b = document.querySelector('button[title^="Configure keyboard"]'); if (b) b.click(); return !!b; })()`);
  await sleep(1500);
  console.log('fire buttons', await evaluate(`[...document.querySelectorAll('.v-dialog button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).filter((t) => /^Fire/.test(t)).join(' | ')`));
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape', bubbles: true}))`);
  await sleep(800);
  await evaluate(`${buttonWith('/save rom/i')}.click()`);
  await sleep(800);
  console.log('save menu', await evaluate(`[...document.querySelectorAll('.v-menu__content .v-list-item__title')].map((e) => e.textContent.trim()).join(' | ')`));
};
