// Steps for cdp2c.cjs: builds a 7800 project (VCSGM_PATH, a .vcsgm with console 7800, or STORAGE_JSON, its storage keys) in the app and saves the ROM (ROMOUT, an .a78), with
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
  if (process.env.STORAGE_JSON) {
    // (A project as its storage keys instead, {key: value} with the key after "vcs-game-maker.": a project read from a browser.)
    const keys = JSON.parse(fs.readFileSync(process.env.STORAGE_JSON, 'utf8'));
    await evaluate(`(() => { const keys = ${JSON.stringify(keys)}; Object.entries(keys).forEach(([k, v]) =>
      localStorage.setItem('vcs-game-maker.' + k, typeof v === 'string' ? v : JSON.stringify(v))); return 1; })()`);
    await evaluate('location.reload()');
    for (let i = 0; i < 40; i++) {
      await sleep(1000);
      if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break;
    }
    await sleep(2000);
    await evaluate("sessionStorage.removeItem('vcsgm-last-loaded-rom'); window.__vcs7800 = null");
  } else {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    if (await evaluate("!!window.__vcs7800 || /failed|Error while/i.test(document.body.innerText)")) break;
  }
  await sleep(1000);
  // (DUMPDIR: the program and the PNGs it reads as DUMPDIR/game.bas, for tests/js7800/romsizes.cjs to build again; a failed build too, to
  // find its assembler error there.)
  const dump = async (source) => {
    if (!process.env.DUMPDIR) return;
    const files = JSON.parse(await evaluate(`JSON.stringify(Object.fromEntries(Object.entries(window.__vcs7800files || {}).map(([k, v]) => [k, Array.from(v)])))`) || '{}');
    fs.mkdirSync(process.env.DUMPDIR, {recursive: true});
    fs.writeFileSync(require('path').join(process.env.DUMPDIR, 'game.bas'), source || '');
    Object.entries(files).forEach(([name, bytes]) => {
      const file = require('path').join(process.env.DUMPDIR, name);
      fs.mkdirSync(require('path').dirname(file), {recursive: true});
      fs.writeFileSync(file, Buffer.from(bytes));
    });
  };
  const out = process.env.ROMOUT;
  const base = out.replace(/\.a78$/, '');
  const base64 = await evaluate("sessionStorage.getItem('vcsgm-last-loaded-rom')");
  const built = await evaluate('window.__vcs7800');
  if (base64 && built) {
    fs.writeFileSync(out, Buffer.from(base64, 'base64'));
    fs.writeFileSync(base + '.sym', built.symbols || '');
    fs.writeFileSync(base + '.bas', built.source || '');
    fs.writeFileSync(base + '.list.txt', built.list || '');
    await dump(built.source);
    console.log('saved', out);
    // (LOGMATCH: a regular expression; the lines of the page (the compile log among them) it matches are printed, the warnings of a build.)
    if (process.env.LOGMATCH) {
      const text = await evaluate('document.body.innerText');
      const re = new RegExp(process.env.LOGMATCH);
      [...new Set(String(text).split('\n').filter((line) => re.test(line)))].forEach((line) => console.log('LOG', line));
    }
  } else {
    console.log('-- not built');
    const source = await evaluate('window.__vcs7800src || ""');
    if (source) fs.writeFileSync(base + '.bas', source);
    if (source) await dump(source);
    console.log(await evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error')].map((e) => e.textContent.trim()).slice(-20).join('\\n')`));
    console.log('-- error', await evaluate(`(document.querySelector('.error-message') || {}).textContent || ''`));
  }
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
