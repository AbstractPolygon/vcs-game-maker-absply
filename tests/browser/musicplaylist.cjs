// Steps for cdp2c.cjs: the Music tab's Sequencer (hooks/music-playlist.js). Loads VCSGM_PATH (a song with clips, as tests/projects/lanes_std),
// opens the Sequencer and prints: the clips on each lane (pattern, start, count), the first clip after a drag of 40px to the right (the
// mouse, on the clip) and after Undo, the clips after Add pattern on lane 1 and after the remove of that clip, the zoom after Zoom in, a
// click on a clip (the pattern the Pattern Editor shows), and whether the playhead shows and moves while the song plays.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false});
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
  // (The Sequencer opened when it is collapsed.)
  await evaluate(`(() => { const vm = ${VM}; const song = vm.activeSong(); if (vm.isSequenceCollapsed(song)) vm.toggleSequenceCollapsed(song); return 1; })()`);
  await sleep(1500);
  const clips = () => evaluate(`(() => { const vm = ${VM}; const song = vm.activeSong(); return vm.playlistLanes().map((lane) => lane.value + ': ' +
    vm.clipsOnLane(song, lane.value).map((c) => 'p' + c.patternId + '@' + c.start + 'x' + c.count).join(' ')).join(' | ') +
    '  (stored ' + (song.clips ? song.clips.length : 'none') + ', elements ' + document.querySelectorAll('.playlist-clip').length + ')'; })()`);
  console.log('clips    ', await clips());
  const box = await evaluate(`(() => { const e = document.querySelector('.playlist-clip'); e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect();
    return {x: r.x + Math.min(20, r.width / 2), y: r.y + r.height / 2, w: r.width}; })()`);
  await sleep(300);
  const box2 = await evaluate(`(() => { const r = document.querySelector('.playlist-clip').getBoundingClientRect(); return {x: r.x + Math.min(20, r.width / 2), y: r.y + r.height / 2}; })()`);
  console.log('first clip width', Math.round(box.w), 'px, zoom', await evaluate(`${VM}.sequencerZoom`));
  await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: box2.x, y: box2.y});
  await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: box2.x, y: box2.y, button: 'left', clickCount: 1, buttons: 1});
  for (let k = 1; k <= 8; k++) {
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: box2.x + k * 5, y: box2.y, button: 'left', buttons: 1}); await sleep(30);
  }
  await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: box2.x + 40, y: box2.y, button: 'left', clickCount: 1, buttons: 0});
  await sleep(800);
  console.log('dragged  ', await clips());
  await evaluate(`(() => { ${VM}.handleSequencerUndo(); return 1; })()`);
  await sleep(800);
  console.log('undo     ', await clips());
  await evaluate(`(() => { const vm = ${VM}; const song = vm.activeSong(); vm.playlistAddLane = 1; vm.handleAddClip(song, song.patterns[0].id); return 1; })()`);
  await sleep(800);
  console.log('added    ', await clips());
  await evaluate(`(() => { const vm = ${VM}; const song = vm.activeSong(); const last = vm.clipsOnLane(song, 1).slice(-1)[0]; vm.handleRemoveClip(song, last); return 1; })()`);
  await sleep(800);
  console.log('removed  ', await clips());
  await evaluate(`(() => { ${VM}.stepSequencerZoom(1); return 1; })()`);
  await sleep(500);
  console.log('zoom in  ', await evaluate(`${VM}.sequencerZoom`), 'first clip width', await evaluate('Math.round(document.querySelector(\'.playlist-clip\').getBoundingClientRect().width)'));
  // A click on a clip (no move): its pattern in the Pattern Editor.
  const last = await evaluate(`(() => { const es = [...document.querySelectorAll('.playlist-clip')]; const e = es[es.length - 1]; e.scrollIntoView({block: 'center'});
    const r = e.getBoundingClientRect(); return {x: r.x + Math.min(10, r.width / 2), y: r.y + r.height / 2}; })()`);
  await sleep(300);
  await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: last.x, y: last.y, button: 'left', clickCount: 1, buttons: 1});
  await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: last.x, y: last.y, button: 'left', clickCount: 1, buttons: 0});
  await sleep(1500);
  console.log('clicked  ', await evaluate(`(() => { const vm = ${VM}; const song = vm.activeSong(); const p = vm.activePattern(song); return 'pattern editor shows ' + (p ? p.id + ' ' + p.name : 'none'); })()`));
  await evaluate(`(() => { const vm = ${VM}; vm.handlePlaySong(vm.activeSong()); return 1; })()`);
  const head = '[...document.querySelectorAll(\'.playlist-playhead\')].map((e) => e.style.display + \' \' + e.style.transform).slice(0, 1).join()';
  await sleep(700);
  const h1 = await evaluate(head);
  await sleep(700);
  const h2 = await evaluate(head);
  console.log('playhead ', h1, '->', h2, h1 !== h2 && /block/.test(h2) ? 'moves' : 'STILL');
  await evaluate(`(() => { ${VM}.handleStop(); return 1; })()`);
};
