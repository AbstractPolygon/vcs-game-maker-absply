// Steps for cdp2c.cjs: the Title tab's Picture card on the second console (asked 2026-12-20: "pictures can be selected on the title page
// to display, but they'll be drawn on the pictures tab"). titlepic_7800.vcsgm (tests/projects/mktitlepic7800.cjs: page 9 with a 48x1 and
// picture cards 9:2 picture 1 at x 40, 9:3 picture 2 at x 100, 9:4 naming picture 7, which is not there).
// Checks: the three cards are labelled Picture; 9:2 and 9:3 have a preview the width of the screen (its PNG 160 wide, the picture's rows
// tall), 9:4 none and a note to pick a picture; the add menu offers Picture; a new Picture card names the first picture at 0, 0; its X set
// to 50 is stored and Undo puts 0 back; no errors.
// usage (from tests/browser): VCSGM_PATH=.../titlepic_7800.vcsgm STEPS=./titlepiccard7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  let failed = 0;
  const ok = (name, pass, detail) => {
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  };
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1400, deviceScaleFactor: 1, mobile: false});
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
  await evaluate(`location.hash = '#/titlescreen'`);
  await sleep(4000);
  // (The page opens collapsed: open it.)
  await evaluate(`(() => { if (!document.querySelector('.titlescreen-card')) document.querySelector('.titlescreen-collapse-btn').click(); return 1; })()`);
  await sleep(1500);
  const labels = await evaluate(`[...document.querySelectorAll('.titlescreen-card .titlescreen-id-badge')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()).join(' | ')`);
  // (The 48x1 is made into a picture on the second console: utils/title-pictures-7800.js.)
  ok('labels', (labels.match(/Picture/g) || []).length === 4, labels);
  // (And each card that is collapsed.)
  await evaluate(`[...document.querySelectorAll('.titlescreen-card')].forEach((card) => { if (!card.querySelector('.titlescreen-card-body'))
    card.querySelector('.titlescreen-collapse-btn').click(); })`);
  await sleep(1500);
  const previews = await evaluate(`(async () => { const imgs = [...document.querySelectorAll('.titlescreen-picture-preview')];
    await Promise.all(imgs.map((img) => (img.complete ? 1 : new Promise((r) => { img.onload = r; }))));
    return imgs.map((img) => img.naturalWidth + 'x' + img.naturalHeight).join(' '); })()`);
  ok('previews', previews === '160x8 160x18 160x12', previews);
  const hints = await evaluate(`[...document.querySelectorAll('.titlescreen-card .titlescreen-player-hint')].map((p) => p.textContent.trim()).filter((t) => /picture/i.test(t)).map((t) => t.slice(0, 30)).join(' | ')`);
  ok('missing picture note', /Pick a picture/.test(hints), hints);
  // (SHOT: a picture of the tab, the picture cards scrolled into view.)
  if (process.env.SHOT) {
    await evaluate(`document.querySelectorAll('.titlescreen-card')[1].scrollIntoView()`);
    await sleep(500);
    const shot = await send('Page.captureScreenshot', {format: 'png'});
    require('fs').writeFileSync(process.env.SHOT, Buffer.from(shot.result.data, 'base64'));
  }
  const vm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.handlePictureCardChange)`;
  const options = await evaluate(`${vm}.addCardOptions.map((o) => o.type).join(',')`);
  ok('add menu offers Picture', /picture/.test(options), options);
  await evaluate(`(() => { const v = ${vm}; v.handleAddCard(v.state.screens[0], 'picture'); return 1; })()`);
  await sleep(800);
  const stored = `JSON.parse(localStorage.getItem('vcs-game-maker.titleScreen'))`;
  const added = await evaluate(`(() => { const s = ${stored}; const c = s.screens[0].cards[s.screens[0].cards.length - 1]; return c.type + ':' + c.pictureId + ':' + c.x + ':' + c.y; })()`);
  ok('new card', added === 'picture:1:0:0', added);
  await evaluate(`(() => { const v = ${vm}; const cards = v.state.screens[0].cards; v.handlePictureCardChange(cards[cards.length - 1], 'x', 50); return 1; })()`);
  await sleep(800);
  const lastX = `(() => { const s = ${stored}; const c = s.screens[0].cards[s.screens[0].cards.length - 1]; return c.x; })()`;
  ok('x stored', (await evaluate(lastX)) === 50, await evaluate(lastX));
  await evaluate(`[...document.querySelectorAll('button')].find((b) => /undo/i.test(b.title || '')).click()`);
  await sleep(800);
  ok('undo x', (await evaluate(lastX)) === 0, await evaluate(lastX));
  console.log('errors', await evaluate('(window.__errors || []).join(\' | \')'));
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
