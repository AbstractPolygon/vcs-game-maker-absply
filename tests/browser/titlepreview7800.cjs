// Steps for cdp2c.cjs: loads VCSGM_PATH (a 7800 project), opens the Title tab, clicks the Play button of page TITLE_PAGE (1 = the first
// shown) and saves the preview ROM (ROMOUT, an .a78) with its .bas, .sym and .list.txt; prints the build log's warning and error lines and
// whether the byte labels of the Title tab show. Needs tests/hooks/hook_7800.cjs on.
// usage (from tests/browser): VCSGM_PATH=... TITLE_PAGE=2 ROMOUT=x.a78 STEPS=./titlepreview7800.cjs node cdp2c.cjs
const fs = require('fs');
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break;
  }
  await sleep(2000);
  await evaluate("sessionStorage.removeItem('vcsgm-last-loaded-rom'); window.__vcs7800 = null");
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`location.hash = '#/titlescreen'`);
  for (let i = 0; i < 30; i++) { await sleep(1000); if (await evaluate("document.querySelectorAll('.titlescreen-play-btn').length")) break; }
  await sleep(1500);
  console.log('byte labels:', await evaluate("document.querySelectorAll('.title-total-bytes, .graphic-bytes').length"));
  const page = +(process.env.TITLE_PAGE || 1);
  const clicked = await evaluate(`(() => { const b = document.querySelectorAll('.titlescreen-play-btn')[${page - 1}]; if (!b) return false; b.click(); return true; })()`);
  if (!clicked) { console.log('NO PLAY BUTTON for page', page); return; }
  for (let i = 0; i < 240; i++) {
    await sleep(500);
    if (await evaluate("!!window.__vcs7800 || /failed|Error while/i.test(document.body.innerText)")) break;
  }
  await sleep(1000);
  const text = await evaluate('document.body.innerText');
  console.log(text.split('\n').filter((line) => /error|fail|warning|Title screen page|preview/i.test(line)).slice(0, 20).join('\n'));
  const out = process.env.ROMOUT;
  const base = out.replace(/\.a78$/, '');
  const built = await evaluate('window.__vcs7800');
  if (built && built.rom) {
    fs.writeFileSync(out, Buffer.from(built.rom));
    fs.writeFileSync(base + '.sym', built.symbols || '');
    fs.writeFileSync(base + '.bas', built.source || '');
    fs.writeFileSync(base + '.list.txt', built.list || '');
    console.log('saved', out);
  } else {
    console.log('-- not built');
  }
};
