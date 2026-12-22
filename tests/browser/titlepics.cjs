// Steps for cdp2c.cjs: the Title tab's Picture cards (second console, hooks/title-picture-cards.js), every card opened: each preview
// (a hash of its image and its width and aspect ratio), the note under it, the color squares and their titles; and the notes of the cards
// with no preview. Compare a run before and after a change with diff.
// usage (from tests/browser): VCSGM_PATH=.../titlepic_7800.vcsgm STEPS=./titlepics.cjs node cdp2c.cjs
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
  await evaluate('location.hash = \'#/titlescreen\'');
  await sleep(4000);
  for (let i = 0; i < 4; i++) {
    await evaluate('document.querySelectorAll(\'.v-main .card-collapse-btn\').forEach((b) => { if (/^Expand/.test(b.title)) b.click(); })');
    await sleep(1000);
  }
  const snap = () => evaluate(`(() => {
    const hash = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h; };
    return [...document.querySelectorAll('.v-main .titlescreen-picture-preview')].map((img, i) => {
      const box = img.parentElement;
      const hint = box.querySelector('.titlescreen-player-hint');
      const squares = [...box.querySelectorAll('[title^="Palette "]')].map((e) => e.title.replace(/ of the picture on this card/, ''));
      return i + ': image ' + hash(img.src) + ' ' + img.style.width + ' ' + img.style.aspectRatio + ' | ' + (hint ? hint.textContent.trim() : '') +
        ' | ' + squares.length + ' squares: ' + squares.slice(0, 3).join('; ');
    }).join('\\n') || 'no picture previews';
  })()`);
  console.log(await snap());
  console.log('notes without a preview:', await evaluate('[...document.querySelectorAll(\'.v-main .titlescreen-player-hint\')].map((e) => e.textContent.trim()).filter((t) => /Pictures tab|leaves it out/.test(t)).join(\' / \')'));
};
