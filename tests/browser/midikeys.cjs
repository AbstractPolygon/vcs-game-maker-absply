// Steps for cdp2c.cjs: the Music tab's MIDI keyboard input with a stand-in MIDI input (navigator.requestMIDIAccess replaced before the page
// loads; window.__midiKey(note, on) sends a key). Loads VCSGM_PATH (a project with a song, e.g. projects/music_std.vcsgm), turns MIDI on,
// then: step by step at the cursor after Right Right Left (notes at steps 1, 2...), a key the instrument has no row for (its label flashes
// red), and Record while the pattern plays (a key held about a beat). Prints the notes of the instrument being edited after each part.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `
    if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }
    (() => {
      const input = {onmidimessage: null};
      window.__midiKey = (note, on) => input.onmidimessage && input.onmidimessage({data: [on ? 0x90 : 0x80, note, on ? 100 : 0]});
      navigator.requestMIDIAccess = async () => ({inputs: new Map([['stand-in', input]]), onstatechange: null});
    })();`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/music'});
  await sleep(5000);
  // The pattern editor opened, if it starts collapsed.
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /Expand this pattern/.test(x.title || '')); if (b) b.click(); return 1; })()`);
  await sleep(2500);
  const notes = `(() => [...document.querySelectorAll('.piano-roll-row')].map((row) => {
      const label = row.querySelector('.piano-roll-label');
      const cells = [...row.querySelectorAll('.piano-roll-cell')];
      const steps = cells.map((c, i) => (c.classList.contains('piano-roll-cell-active') && !c.classList.contains('piano-roll-cell-foreign') ? (c.classList.contains('piano-roll-cell-continuation') ? '-' : i) : null))
        .filter((x) => x !== null);
      return steps.length ? label.textContent.trim() + ': ' + steps.join(' ') : null;
    }).filter(Boolean).join('; '))()`;
  const click = (re) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => ${re}.test(x.title || '')); if (!b) return 'none'; b.click(); return b.title; })()`);
  const key = (k) => evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', {key: '${k}', bubbles: true}))`);
  console.log('rows shown:', await evaluate("document.querySelectorAll('.piano-roll-row').length"));
  console.log('notes before:', await evaluate(notes));
  console.log('midi button:', await click('/^MIDI keyboard .off/'));
  await sleep(500);
  console.log('midi now:', await evaluate("([...document.querySelectorAll('button')].find((x) => /^MIDI keyboard/.test(x.title || '')) || {}).title"));
  console.log('step button:', await click('/^Step by step/'));
  await sleep(300);
  await key('ArrowRight'); await key('ArrowRight'); await key('ArrowLeft');
  await sleep(300);
  // Labels the instrument can play and one it cannot, as note numbers.
  const midiOf = `((text) => { const m = /^([A-G])(#?)(-?\\d+)/.exec(text.split('/')[0]); if (!m) return null;
      return (Number(m[3]) + 1) * 12 + {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11}[m[1]] + (m[2] ? 1 : 0); })`;
  const playable = await evaluate(`[...document.querySelectorAll('.piano-roll-label')].filter((l) => !l.classList.contains('piano-roll-label-row-unavailable')).map((l) => ${midiOf}(l.textContent.trim())).filter((n) => n !== null)`);
  const unplayable = await evaluate(`[...document.querySelectorAll('.piano-roll-label.piano-roll-label-row-unavailable')].map((l) => ${midiOf}(l.textContent.trim())).filter((n) => n !== null)`);
  console.log('playable rows:', playable.length, 'unplayable rows:', unplayable.length);
  for (const n of playable.slice(0, 3)) {
    await evaluate(`window.__midiKey(${n}, true)`); await sleep(150); await evaluate(`window.__midiKey(${n}, false)`); await sleep(150);
  }
  await sleep(300);
  console.log('notes after step by step (3 keys from the cursor at step 1):', await evaluate(notes));
  if (unplayable.length) {
    await evaluate(`window.__midiKey(${unplayable[0]}, true)`);
    await sleep(100);
    console.log('red labels on an unplayable key:', await evaluate("[...document.querySelectorAll('.piano-roll-label-midi-miss')].map((l) => l.textContent.trim()).join(', ')"));
    await evaluate(`window.__midiKey(${unplayable[0]}, false)`);
    await sleep(600);
    console.log('red labels after 600 ms:', await evaluate("document.querySelectorAll('.piano-roll-label-midi-miss').length"));
  }
  await click('/^Step by step from the MIDI keyboard .on/');
  console.log('record button:', await click('/^Record from the MIDI keyboard .off/'));
  await sleep(700);
  const n = playable[playable.length - 1];
  await evaluate(`window.__midiKey(${n}, true)`); await sleep(500); await evaluate(`window.__midiKey(${n}, false)`);
  await sleep(300);
  await click('/^Stop the song or pattern playing/');
  await sleep(500);
  console.log(`notes after recording note ${n} for 500 ms:`, await evaluate(notes));
  // A click of Draw still puts a note (the code it shares with the keys).
  await evaluate(`(() => { const row = [...document.querySelectorAll('.piano-roll-row')].find((r) => r.querySelector('.piano-roll-label').textContent.trim() === 'E4');
    row.querySelectorAll('.piano-roll-cell')[12].click(); return 1; })()`);
  await sleep(300);
  console.log('notes after a Draw click on E4 step 12:', await evaluate(notes));
};
