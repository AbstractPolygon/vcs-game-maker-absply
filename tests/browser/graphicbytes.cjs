// Steps for cdp2c.cjs: loads VCSGM_PATH and prints the byte sizes beside the IDs of the Sprites, Playfield and Title tabs' graphics (the
// GraphicBytes badges, see src/utils/graphic-bytes.js): first worked out from the pictures, then after a build (measured), with their titles.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  const badges = async (when) => {
    for (const route of ['player', 'background', 'titlescreen']) {
      await send('Page.navigate', {url: APP + '#/' + route});
      await sleep(3000);
      // (Each folder opened in turn when no graphic is outside the folders.)
      const folders = await evaluate(`document.querySelector('.animation-id-badge, .background-id-badge') ? 0 : document.querySelectorAll('.card-folder-tile').length`);
      for (let folder = 0; folder < Math.max(1, folders); folder++) {
      if (folders) {
        await send('Page.navigate', {url: APP + '#/project'});
        await sleep(1000);
        await send('Page.navigate', {url: APP + '#/' + route});
        await sleep(2500);
        // (Back to the top first: the tab keeps the folder it showed.)
        await evaluate(`(() => { const top = document.querySelector('.card-folder-crumb'); if (top) top.click(); return 1; })()`);
        await sleep(800);
        await evaluate(`(() => { const tile = document.querySelectorAll('.card-folder-tile')[${folder}]; if (tile) tile.click(); return 1; })()`);
      }
      await sleep(1500);
      // (Collapsed pages and cards opened, twice: the cards of a page show once it is open.)
      for (let pass = 0; pass < 2; pass++) {
        await evaluate(`[...document.querySelectorAll('button')].filter((b) => b.querySelector('.mdi-chevron-down')).forEach((b) => b.click())`);
        await sleep(1500);
      }
      const rows = await evaluate(`[...document.querySelectorAll('.graphic-bytes')].map((b) => b.parentElement.innerText.replace(/\\s+/g, ' ').trim() + ' [' + b.title.slice(0, 30) + ']').join('\\n')`);
      const ids = await evaluate(`document.querySelectorAll('.animation-id-badge, .background-id-badge, .titlescreen-id-badge').length`);
      console.log(`--- ${when} ${route}${folders ? ` folder ${folder + 1} of ${folders}` : ''} (${ids} ID badges):\n${rows || '(none)'}`);
      }
    }
  };
  // (AFTER_ONLY=1: the tabs and their cards are first opened after the build.)
  if (!process.env.AFTER_ONLY) await badges('before build');
  await send('Page.navigate', {url: APP + '#/project'});
  await sleep(3000);
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
  let text = '';
  for (let i = 0; i < 400; i++) { await sleep(500); text = await evaluate('document.body.innerText'); if (/Build succeeded|Build failed/i.test(text)) break; }
  console.log(/Build succeeded/i.test(text) ? 'BUILD SUCCEEDED' : /Build failed/i.test(text) ? 'BUILD FAILED' : 'NO RESULT');
  await badges('after build');
};
