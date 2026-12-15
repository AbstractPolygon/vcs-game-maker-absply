// Steps for cdp2c.cjs: builds a 7800 project (VCSGM_PATH, a .vcsgm with console 7800) in the app and saves the ROM (ROMOUT, an .a78), with
// the 7800basic program (.bas), the symbols (.sym) and the list (.list.txt) next to it, for tests/js7800/ramwatch.cjs. Needs
// tests/hooks/hook_7800.cjs on (node tests/hooks/unhook.cjs takes it out again).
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
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    if (await evaluate("!!window.__vcs7800 || /failed|Error while/i.test(document.body.innerText)")) break;
  }
  await sleep(1000);
  const out = process.env.ROMOUT;
  const base = out.replace(/\.a78$/, '');
  const base64 = await evaluate("sessionStorage.getItem('vcsgm-last-loaded-rom')");
  const built = await evaluate('window.__vcs7800');
  if (base64 && built) {
    fs.writeFileSync(out, Buffer.from(base64, 'base64'));
    fs.writeFileSync(base + '.sym', built.symbols || '');
    fs.writeFileSync(base + '.bas', built.source || '');
    fs.writeFileSync(base + '.list.txt', built.list || '');
    console.log('saved', out);
  } else {
    console.log('-- not built');
    const source = await evaluate('window.__vcs7800src || ""');
    if (source) fs.writeFileSync(base + '.bas', source);
    console.log(await evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error')].map((e) => e.textContent.trim()).slice(-20).join('\\n')`));
    console.log('-- error', await evaluate(`(document.querySelector('.error-message') || {}).textContent || ''`));
  }
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
