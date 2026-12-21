// Steps for cdp2c.cjs: loads a 7800 project (VCSGM_PATH) and saves a picture of the Pictures tab and of the Playfield tab (SHOTDIR/pictures.png,
// SHOTDIR/playfield.png) and of the Sprite tab (SHOTDIR/sprite.png), to compare the cards' layout; prints the boxes of the first picture card's fields.
const fs = require('fs');
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1400, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  await sleep(8000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(5000);
  const dir = process.env.SHOTDIR;
  for (const [route, name] of [['#/pictures', 'pictures'], ['#/background', 'playfield']]) {
    await send('Page.navigate', {url: APP + route});
    await sleep(5000);
    const shot = await send('Page.captureScreenshot', {format: 'png'});
    fs.writeFileSync(`${dir}/${name}.png`, Buffer.from(shot.result.data, 'base64'));
  }
  await send('Page.navigate', {url: APP + '#/pictures'});
  await sleep(4000);
  console.log(await evaluate(`(() => { const card = document.querySelector('.picture-card'); if (!card) return 'no card';
    const c = card.getBoundingClientRect();
    return [...card.querySelectorAll('.v-input, .picture-id-badge, .picture-id, .v-btn')].map((e) => { const r = e.getBoundingClientRect();
      return (e.className.split(' ').find((n) => n.startsWith('picture-')) || e.tagName) + ' ' + Math.round(r.left - c.left) + ',' + Math.round(r.top - c.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); }).join('\\n'); })()`));
};
