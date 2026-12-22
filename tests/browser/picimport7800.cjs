// Steps for cdp2c.cjs: the Import button of a picture card (asked 2026-12-21; views/PictureEditor.vue handleImportFrames). Loads VCSGM_PATH,
// opens the Pictures tab and imports IMAGES (paths, comma between them) into the first picture: with REPLACE=1 the frames replaced (the
// picture takes the first image's size), else added. The input the app makes is caught (its click) and given the files. Prints the picture's
// size, frames and the count of each number in its first new frame.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000); if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  let doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`location.hash = '#/pictures'`);
  await sleep(5000);
  const vm = `(() => { const chain = (v) => (v ? [v, ...chain(v.$parent)] : []);
    return [...document.querySelectorAll('*')].flatMap((e) => chain(e.__vue__)).find((v) => v.handleImportFrames); })()`;
  const describe = () => evaluate(`(() => { const p = JSON.parse(localStorage.getItem('vcs-game-maker.pictures7800')).pictures[0];
    const f = p.frames[p.frames.length - 1].pixels; const counts = {};
    f.flat().forEach((v) => { counts[v] = (counts[v] || 0) + 1; });
    return 'frames ' + p.frames.length + ', size ' + f[0].length + 'x' + f.length + ', last frame values ' + JSON.stringify(counts); })()`);
  console.log('before', await describe());
  await evaluate(`(() => { HTMLInputElement.prototype.click = function() { this.id = '__chooser'; document.body.appendChild(this); };
    const v = ${vm}; v.replaceFramesOnImport = ${process.env.REPLACE === '1'}; v.handleImportFrames(v.state.pictures[0]); return true; })()`);
  await sleep(500);
  doc = await send('DOM.getDocument', {depth: -1});
  const chooser = await send('DOM.querySelector', {nodeId: doc.result.root.nodeId, selector: '#__chooser'});
  await send('DOM.setFileInputFiles', {nodeId: chooser.result.nodeId, files: process.env.IMAGES.split(',')});
  await sleep(3000);
  console.log('after', await describe());
  await evaluate(`document.querySelector('.graphic-editor-toolbar').__vue__.handleUndo()`);
  await sleep(1000);
  console.log('undone', await describe());
};
