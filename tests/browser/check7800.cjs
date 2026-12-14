// Steps for cdp2c.cjs: the Atari 7800 build (hooks/rom-7800.js) and emulator (public/js7800). A fresh profile with the Console option on
// 7800 (and the options in OPTIONS7800, a JSON object, if set), then:
// - Update ROM, and the build log it makes;
// - which emulator runs (window.gopher2600.getEmulatorInfo) and the canvas: its size, CSS box, and the box of the pixels that are not black;
// - the same after holding D (player 1 right) for a second (the template's sprite moves right) and S (down) for half a second;
// - the panel's buttons, and the picture after the Pause button and A held for half a second (paused: the sprite stays), then after Pause again and A
//   (it moves left);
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
  const key = async (code, ms) => {
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', {code: '${code}', key: '${code}', bubbles: true}))`);
    await sleep(ms);
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keyup', {code: '${code}', key: '${code}', bubbles: true}))`);
    await sleep(300);
  };
  await key('KeyD', 1000);
  console.log('after right 1s', await evaluate(picture));
  await key('KeyS', 500);
  console.log('after down 0.5s', await evaluate(picture));
  // The panel's Pause button (the Color/B&W switch's place): 7800basic's pause routine stops the game, a second press starts it again.
  console.log('panel buttons', await evaluate(`[...document.querySelectorAll('.panel-switches-row button')].map((b) => b.textContent.trim()).filter(Boolean).join(' | ')`));
  const pause = async () => {
    await evaluate(`${buttonWith('/^\\s*pause\\s*$/i')}.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}))`);
    await sleep(200);
    await evaluate(`${buttonWith('/^\\s*pause\\s*$/i')}.dispatchEvent(new MouseEvent('mouseup', {bubbles: true}))`);
    await sleep(300);
  };
  await pause();
  await key('KeyA', 500);
  console.log('paused, after left 0.5s', await evaluate(picture));
  await pause();
  await key('KeyA', 500);
  console.log('pause again, after left 0.5s', await evaluate(picture));
  await evaluate(`${buttonWith('/save rom/i')}.click()`);
  await sleep(800);
  console.log('save menu', await evaluate(`[...document.querySelectorAll('.v-menu__content .v-list-item__title')].map((e) => e.textContent.trim()).join(' | ')`));
};
