// Steps for cdp2c.cjs: the Music tab's piano roll sizes (hooks/piano-roll-size.js): the zoom buttons, and real drags of the pitch grid's
// bottom and top handles and the volume row's handle, with the sizes and localStorage values before and after each.
// (A project with a song: tests/projects/music_std.vcsgm. PROBE=1 lists the tab's classes and button titles first.)
// usage (from tests/browser): [VCSGM_PATH=...] [PROBE=1] STEPS=./musicsize.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 1400, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  await evaluate('location.hash = \'#/music\'');
  await sleep(4000);
  if (process.env.PROBE) {
    console.log(await evaluate(`(() => { const c = new Map(); document.querySelectorAll('.v-main *').forEach((e) => e.classList.forEach((k) => { if (/piano|pattern|song|sequen/.test(k)) c.set(k, (c.get(k) || 0) + 1); })); return [...c].map(([k, v]) => k + ':' + v).join(' '); })()`));
    console.log(await evaluate('[...document.querySelectorAll(\'.v-main button\')].map((b) => b.title).filter(Boolean).slice(0, 60).join(\' | \')'));
  }
  // (A folded pattern opened first.)
  await evaluate('(() => { const b = [...document.querySelectorAll(\'.v-main button\')].find((x) => x.title === \'Expand this pattern\'); if (b) b.click(); })()');
  await sleep(2500);
  const state = () => evaluate(`(() => {
    const h = (sel) => { const e = document.querySelector('.v-main ' + sel); return e ? Math.round(e.getBoundingClientRect().height) : 'none'; };
    return 'zoom ' + localStorage.getItem('vcs-game-maker.zoom.music-piano-roll') +
      ' | grid ' + h('.piano-roll-scroll') + ' (' + localStorage.getItem('vcs-game-maker.music-piano-roll.pitch-grid-height') + ')' +
      ' | volume ' + h('.piano-roll-volume-cell') + ' (' + localStorage.getItem('vcs-game-maker.music-piano-roll.volume-row-height') + ')';
  })()`);
  const drag = async (sel, index, dy) => {
    const at = JSON.parse(await evaluate(`(() => { const e = document.querySelectorAll('.v-main ${sel}')[${index}]; if (!e) return 'null';
      e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
    if (!at) return 'no ' + sel;
    const [x, y] = at;
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1});
    for (let k = 1; k <= 5; k++) await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y: y + dy * k / 5, button: 'left', buttons: 1});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y: y + dy, button: 'left', clickCount: 1, buttons: 0});
    await sleep(600);
    return 'dragged';
  };
  console.log('start      ', await state());
  await evaluate('[...document.querySelectorAll(\'.v-main button\')].find((b) => b.title === \'Zoom in\').click()');
  await sleep(600);
  console.log('zoom in    ', await state());
  await evaluate('[...document.querySelectorAll(\'.v-main button\')].find((b) => b.title === \'Zoom out\').click()');
  await sleep(600);
  console.log('zoom out   ', await state());
  const handles = await evaluate('[...document.querySelectorAll(\'.v-main .piano-roll-height-resize-handle\')].map((e) => Math.round(e.getBoundingClientRect().height) > 0).join(\',\')');
  console.log('height handles shown', handles);
  // (The shown handles in page order: the grid's top one, then its bottom one.)
  const shown = await evaluate('[...document.querySelectorAll(\'.v-main .piano-roll-height-resize-handle\')].map((e, i) => (e.getBoundingClientRect().height > 0 ? i : -1)).filter((i) => i >= 0).join(\',\')');
  const [top, bottom] = shown.split(',').map(Number);
  console.log('grid +50  ', await drag('.piano-roll-height-resize-handle', bottom, 50), await state());
  console.log('top up 30 ', await drag('.piano-roll-height-resize-handle', top, -30), await state());
  console.log('volume +40', await drag('.piano-roll-volume-resize-handle', 0, 40), await state());
  console.log('mouse after release', await evaluate('document.querySelector(\'.v-main .piano-roll-scroll\') ? \'ok\' : \'\''));
};
