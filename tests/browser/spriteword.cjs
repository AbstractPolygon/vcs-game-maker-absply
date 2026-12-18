// Steps for cdp2c.cjs: the sprites named "Sprite N" on the second console, "Player N" on the 2600 (asked 2026-12-17). Opens VCSGM_PATH and
// goes to the Actions tab, then prints the text of the first sprite blocks of the workspace, of a new block of each sprite block type made
// there (sprite_player_get / set / change, animation id, animation finished, set animation, width), the options of their Player dropdown
// (the first few and the last), the Collided and When ... collide dropdowns, the Jump block's, the Fire block's, the trigger "by" list and
// the scene point sprites; then the Options tab's Sprites hint and choices, and the Scene tab's sprite list of the first scene, if any.
// usage (from tests/browser): VCSGM_PATH=.../sprites128_7800.vcsgm STEPS=./spriteword.cjs node cdp2c.cjs
const TYPES = ['sprite_player_get', 'sprite_player_set', 'sprite_player_change', 'sprite_player_animation_id_get', 'sprite_player_animation_finished',
  'sprite_player_set_animation', 'collision_get', 'collision_when', 'sprite_platformer', 'sprite_missile_fire', 'trigger_on', 'scene_point_move'];
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/'});
  await sleep(6000);
  const setup = `const ws = [...document.querySelectorAll('*')].map((e) => e.__vue__).find((v) => v && v.workspace && v.workspace.getAllBlocks).workspace;`;
  const run = (expression) => evaluate(`(() => { ${setup}; return (${expression}); })()`);
  console.log('workspace:', await run(`ws.getAllBlocks(true).filter((b) => /^sprite_player/.test(b.type)).slice(0, 3).map((b) => b.toString()).join(' | ')`));
  // (Each block: its text, then each dropdown's options: the first 3 and the last.)
  console.log(await run(`${JSON.stringify(TYPES)}.map((type) => {
    let b;
    try { b = ws.newBlock(type); b.initSvg(); b.render(); } catch (e) { return type + ': (not made: ' + e.message + ')'; }
    const dropdowns = b.inputList.flatMap((input) => input.fieldRow).filter((f) => f.getOptions && f.name && !/^(VAR|PICK_BY|BOXMODE|OP)$/.test(f.name))
      .map((f) => { const o = f.getOptions(false).map((x) => x[0]); return f.name + ': ' + o.slice(0, 3).join(', ') + ' ... ' + o[o.length - 1] + ' (' + o.length + ')'; });
    const text = b.toString();
    b.dispose();
    return type + ': ' + text + '\\n    ' + dropdowns.join('\\n    ');
  }).join('\\n')`));
  await evaluate(`location.hash = '#/configuration'`);
  await sleep(2500);
  // (The Atari 7800 Options section opened when folded.)
  await evaluate(`(() => { const head = [...document.querySelectorAll('.text-subtitle-1')].find((e) => e.textContent.trim() === 'Atari 7800 Options');
    if (head && !document.querySelector('label') .textContent.includes('Zone')) head.parentElement.click(); return 1; })()`);
  await sleep(1000);
  console.log('Options:', await evaluate(`(() => { const label = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === 'Sprites');
    if (!label) return '(no Sprites select) ' + location.hash + ' ' + [...document.querySelectorAll('label')].map((l) => l.textContent.trim()).slice(0, 30).join(' / '); const select = label.closest('.v-input');
    return select.querySelector('.v-select__selection').textContent.trim() + ' | ' + select.querySelector('.v-messages').textContent.trim(); })()`));
};
