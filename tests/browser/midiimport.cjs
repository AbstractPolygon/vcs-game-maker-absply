// Steps for cdp2c.cjs: a MIDI file imported on the Music tab (handleImportSongMidi in MusicEditor.vue, utils/midi-file.js). The file is made here: a
// lead (C5 D5 E5 F5 quarters, a C4 E4 G4 chord a half note, then key 120, too high), a drum track on MIDI channel 10 (40 beats of kick and snare),
// PPQ 480, the tempo TEMPO (100 if not set) and 50 from beat 8. Loads VCSGM_PATH (projects/music_std.vcsgm, music_dpc or music_pxe), opens the
// dialog with the file (the file picker answered with it), MODE=replace picks "Replace the current song" (song 1, which the project plays; else a new
// song), imports, prints the dialog, the song (clips, each pattern's notes as [step, midi, audf, length]) and builds the ROM. Expected: the chord
// keeps G (an octave down where the instrument cannot play G4), F5 and key 120 octave-shifted, the drums at half the spacing after beat 8, three
// patterns on clips at steps 0, 64 and 128, the build succeeded.
const vl = (v) => { const b = [v & 0x7f]; v >>= 7; while (v) { b.unshift((v & 0x7f) | 0x80); v >>= 7; } return b; };
const chunk = (id, body) => [...Buffer.from(id), (body.length >>> 24) & 255, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255, ...body];
const track = (events) => { const out = []; let last = 0; events.sort((a, b) => a[0] - b[0]).forEach(([t, ...data]) => { out.push(...vl(t - last), ...data); last = t; }); out.push(0, 0xff, 0x2f, 0); return chunk('MTrk', out); };
const Q = 480;
const name = (n) => [0, 0xff, 0x03, n.length, ...Buffer.from(n)];
const tempo = (t, bpm) => { const us = Math.round(60e6 / bpm); return [t, 0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255]; };
// lead: C5 D5 E5 F5 quarters, then a chord C4 E4 G4 a half note, then B9 (too high) a quarter; tempo 100, then 50 at beat 8.
const lead = [name('Lead')];
[72, 74, 76, 77].forEach((k, i) => { lead.push([i * Q, 0x90, k, 90], [(i + 1) * Q, 0x80, k, 0]); });
[60, 64, 67].forEach((k) => { lead.push([4 * Q, 0x90, k, 90], [6 * Q, 0x90, k, 0]); });
lead.push([8 * Q, 0x90, 120, 90], [9 * Q, 0x80, 120, 0]);
const drums = [name('Drums')];
for (let i = 0; i < 40; i++) drums.push([i * Q, 0x99, i % 2 ? 38 : 36, 100], [i * Q + Q / 4, 0x89, i % 2 ? 38 : 36, 0]);
const bytes = [...chunk('MThd', [0, 1, 0, 3, Q >> 8, Q & 255]), ...track([name('Tempo'), tempo(0, +(process.env.TEMPO || 100)), tempo(8 * Q, 50)]), ...track(lead), ...track(drums)];
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/music'});
  await sleep(5000);
  await evaluate(`(() => { window.__midiBytes = ${JSON.stringify(bytes)}; const click = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function() { if (this.type === 'file' && window.__midiBytes) { const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(window.__midiBytes)], 'Test tune.mid')); Object.defineProperty(this, 'files', {value: dt.files}); this.onchange.call(this, {}); return; } return click.call(this); };
    [...document.querySelectorAll('button')].find((b) => /Import a .MID file/.test(b.title || '')).click(); return 1; })()`);
  await sleep(2000);
  console.log('DIALOG', await evaluate(`[...document.querySelectorAll('.v-dialog--active')].map((d) => d.innerText.split(String.fromCharCode(10)).join(' ')).join(' | ')`));
  if (process.env.MODE === 'replace') {
    await evaluate(`[...document.querySelectorAll('.v-dialog--active .v-radio')].find((r) => /Replace/.test(r.innerText)).querySelector('input').click()`);
    await sleep(500);
  }
  await evaluate(`[...document.querySelectorAll('.v-dialog--active button')].find((b) => /Import/.test(b.textContent)).click()`);
  await sleep(3000);
  const songs = await evaluate(`JSON.parse(localStorage.getItem('vcs-game-maker.songs') || 'null')`);
  const keys = await evaluate(`Object.keys(localStorage).filter((k) => /song/i.test(k)).join(',')`);
  console.log('KEYS', keys);
  if (songs) {
    const song = songs.songs[songs.songs.length - 1];
    console.log('SONG', song.id, song.name, song.tempo, JSON.stringify(song.clips), JSON.stringify(song.sequence));
    song.patterns.forEach((p) => console.log('PATTERN', p.id, p.stepCount, JSON.stringify(p.tracks.map((t) => ({ch: t.channel, sfx: t.soundEffectId, notes: t.notes.map((n) => [n.step, n.midi, n.audf, n.length])})))));
  }
  await evaluate("(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()");
  let text = '';
  for (let i = 0; i < 400; i++) { await sleep(500); text = await evaluate('document.body.innerText'); if (/Build succeeded|Build failed/i.test(text)) break; }
  console.log('BUILD', (text.match(/Build (succeeded|failed)[^\n]*/i) || ['none'])[0]);
  const log = await evaluate("[...document.querySelectorAll('.compile-log-line')].map((e) => e.innerText).filter((t) => /error|fail|unresolved|not found/i.test(t)).slice(0, 20).join(' // ')");
  console.log('LOG', log);
};
