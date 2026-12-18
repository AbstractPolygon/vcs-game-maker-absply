// Steps for cdp2c.cjs: loads the project VCSGM (an absolute path, a 2600 project), switches the Console option to the Atari 7800 on the
// Options tab (as a user would), builds, and prints the build log's errors and last lines; saves the 7800basic program to OUTDIR/game.bas
// (with the PNGs it reads) when OUTDIR is set. ROMSIZE (a 7800 ROM size, 256k) sets the size first (the page loaded again with it). Needs tests/hooks/hook_7800.cjs on (node tests/hooks/unhook.cjs takes it out again).
const fs = require('fs');
const path = require('path');
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  const buttonWith = (pattern) => `[...document.querySelectorAll('button')].find((b) => ${pattern}.test(b.textContent))`;
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (await evaluate(`!!${buttonWith('/update rom|rom up to date/i')}`)) break;
  }
  await sleep(1500);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM]});
  await sleep(5000);
  await send('Page.navigate', {url: APP + '#/configuration'});
  await sleep(4000);
  console.log('set', await evaluate(`(() => { try {
    const chain = (v) => (v ? [v, ...chain(v.$parent)] : []);
    const vm = [...document.querySelectorAll('*')].flatMap((e) => chain(e.__vue__)).find((v) => v.consoleOptions);
    vm.consoleChoice = '7800';
    return vm.consoleChoice;
  } catch (e) { return 'ERROR ' + e.stack; } })()`));
  await sleep(4000);
  if (process.env.ROMSIZE) {
    await evaluate(`(() => { const c = JSON.parse(localStorage.getItem('vcs-game-maker.configuration')); c.romSize7800 = '${process.env.ROMSIZE}';
      localStorage.setItem('vcs-game-maker.configuration', JSON.stringify(c)); return 1; })()`);
    await send('Page.reload', {});
    for (let i = 0; i < 60; i++) {
      await sleep(1000);
      if (await evaluate(`!!${buttonWith('/update rom|rom up to date/i')}`)) break;
    }
    await sleep(3000);
  }
  console.log('rom size', await evaluate(`JSON.parse(localStorage.getItem('vcs-game-maker.configuration')).romSize7800`));
  await evaluate('window.__vcs7800src = null; window.__vcs7800files = null');
  await evaluate(`(() => { const b = ${buttonWith('/update rom/i')}; if (b) b.click(); return 1; })()`);
  for (let i = 0; i < 120; i++) {
    await sleep(1000);
    if (await evaluate(`!!${buttonWith('/rom up to date/i')} || /failed|error while building/i.test(document.body.innerText)`)) break;
  }
  await sleep(3000);
  console.log('errors', await evaluate(`[...document.querySelectorAll('.compile-log-error')].map((e) => e.textContent.trim()).join('\\n')`));
  console.log('log end', await evaluate(`[...document.querySelectorAll('.compile-log-info, .compile-log-error')].slice(-6).map((e) => e.textContent.trim()).join('\\n')`));
  console.log('capacity', await evaluate(`(document.querySelector('.rom-capacity') || {}).textContent || ''`));
  console.log('space lines', await evaluate(`((document.querySelector('.rom-capacity-log') || {}).innerText || '').split('\\n').filter((line) => /main area|DMA hole/.test(line)).join(' | ')`));
  const source = await evaluate('window.__vcs7800src');
  if (process.env.OUTDIR && source) {
    fs.mkdirSync(process.env.OUTDIR, {recursive: true});
    fs.writeFileSync(path.join(process.env.OUTDIR, 'game.bas'), source);
    const files = JSON.parse(await evaluate(`JSON.stringify(Object.fromEntries(Object.entries(window.__vcs7800files || {}).map(([k, v]) => [k, Array.from(v)])))`) || '{}');
    Object.entries(files).forEach(([fileName, bytes]) => {
      fs.mkdirSync(path.dirname(path.join(process.env.OUTDIR, fileName)), {recursive: true});
      fs.writeFileSync(path.join(process.env.OUTDIR, fileName), Buffer.from(bytes));
    });
    console.log('saved', Object.keys(files).length, 'files');
  }
};
