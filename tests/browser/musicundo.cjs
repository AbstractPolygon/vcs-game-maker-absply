// Steps for cdp2c.cjs: the Music tab's pattern Undo and Redo with two songs whose patterns have the same ids (each song numbers its patterns
// from 1). Loads VCSGM_PATH, duplicates the first song, renames pattern 1 of the copy, then checks that only the copy has an Undo step (the
// first song's pattern 1 none), that Undo puts the name back and that Redo makes it again. Before the fix of 2026-12-15 the history was kept
// by pattern id alone: the two patterns 1 took each other's snapshot every half second, so both had Undo steps with no edit, and Undo could
// put the other song's pattern in place. Then deletes the first song: the copy, numbered 1 now, keeps its history, not the deleted
// song's (kept by song id, it took the deleted song's).
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000); if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(5000);
  await evaluate('location.hash = \'#/music\'');
  await sleep(4000);
  const VM = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__);
    return out.find((v) => typeof v.handleUndoPattern === 'function'); })()`;
  console.log('music tab', await evaluate(`!!${VM}`));
  await evaluate(`(() => { const vm = ${VM}; vm.handleDuplicateSong(vm.state.songs[0]); return 1; })()`);
  await sleep(1500);
  const report = (label) => evaluate(`(() => { const vm = ${VM}; const [a, b] = vm.state.songs; const pa = a.patterns[0]; const pb = b.patterns[0];
    return '${label}: songs ' + vm.state.songs.length + ', pattern ids ' + pa.id + '/' + pb.id + ', names "' + pa.name + '"/"' + pb.name +
      '", undo ' + vm.canUndoPattern(a, pa) + '/' + vm.canUndoPattern(b, pb) + ', redo ' + vm.canRedoPattern(a, pa) + '/' + vm.canRedoPattern(b, pb); })()`);
  console.log(await report('copied'));
  await sleep(1500);
  console.log(await report('idle  '));
  await evaluate(`(() => { const vm = ${VM}; vm.state.songs[1].patterns[0].name = 'Renamed'; vm.handleChildChange(); return 1; })()`);
  await sleep(1500);
  console.log(await report('rename'));
  await evaluate(`(() => { const vm = ${VM}; const b = vm.state.songs[1]; vm.handleUndoPattern(b, b.patterns[0]); return 1; })()`);
  await sleep(1500);
  console.log(await report('undo  '));
  await evaluate(`(() => { const vm = ${VM}; const b = vm.state.songs[1]; vm.handleRedoPattern(b, b.patterns[0]); return 1; })()`);
  await sleep(1500);
  console.log(await report('redo  '));
  // (The copy's step undone again, then the first song gets an edit and is deleted: the copy is now song 1, with no Undo step
  // and its Redo step, not the deleted song's Undo step.)
  await evaluate(`(() => { const vm = ${VM}; const b = vm.state.songs[1]; vm.handleUndoPattern(b, b.patterns[0]); return 1; })()`);
  await sleep(1500);
  await evaluate(`(() => { const vm = ${VM}; vm.state.songs[0].patterns[0].name = 'First'; vm.handleChildChange(); return 1; })()`);
  await sleep(1500);
  console.log(await report('first '));
  await evaluate(`(() => { const vm = ${VM}; vm.handleDeleteSong(vm.state.songs[0]); return 1; })()`);
  await sleep(1500);
  console.log('delete: ' + await evaluate(`(() => { const vm = ${VM}; const [b] = vm.state.songs; const pb = b.patterns[0];
    return 'songs ' + vm.state.songs.length + ', id ' + b.id + ', name "' + pb.name + '", undo ' + vm.canUndoPattern(b, pb) + ', redo ' +
      vm.canRedoPattern(b, pb); })()`) + ' (expected: undo false, redo true)');
};
