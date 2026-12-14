// Steps for cdp2c.cjs: the "name / ID" dropdown of the blocks that pick a card (blocks/name-or-id.js). Opens VCSGM_PATH (a pick_<kernel>_id project of
// projects/mkpick.cjs: the by ID blocks of before the dropdown, turned into the named blocks by hooks/migrate-name-id-blocks.js) and goes to the
// Actions tab, then prints:
// - each block that picks: its type, the dropdown, the mutation and its inputs (the ID choice: the ID inputs, a variable left in them);
// - the same after switching each to "name" and back to "ID" (the name fields back; a variable that was in an ID input left beside the block);
// - a new block of each type, switched to ID and back, and the inputs of each choice;
// - the saved workspace (local storage) after a reload: the blocks again, from it;
// - the blocks of the toolbox categories Data, Music, Note, Scene, Text, Vox and Animation (the flyouts drawn), and the page's errors.
const PICK_TYPES = ['data_table_size', 'data_get_element', 'data_get_bit', 'music_play_song', 'music_song_playing', 'music_song_stopped_by_id',
  'music_note_played', 'scene_set', 'trigger_on', 'sprite_player_set_animation', 'speech_use_voice', 'speech_say_text', 'text_minikernel_show_named',
  'text_minikernel_show_named_row', 'text_minikernel_show_named_scroll'];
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
  const setup = `
    window.__ws = [...document.querySelectorAll('*')].map((e) => e.__vue__).find((v) => v && v.workspace && v.workspace.getAllBlocks).workspace;
    window.__types = ${JSON.stringify(PICK_TYPES)};
    window.__describe = (b) => b.type + ' ' + b.getFieldValue('PICK_BY') + ' m=' + (b.mutationToDom ? b.mutationToDom().getAttribute('pick') : '-') + ' [' +
      b.inputList.map((input) => (input.name || '_') + (input.connection && input.connection.targetBlock() ?
        ':' + (input.connection.targetBlock().isShadow() ? 's' : '') + input.connection.targetBlock().type : '') +
        (input.fieldRow.filter((f) => f.name && f.isVisible()).length ? '(' + input.fieldRow.filter((f) => f.name && f.isVisible()).map((f) => f.name).join(',') + ')' : '')).join(' ') + ']';
    window.__picks = () => window.__ws.getAllBlocks(true).filter((b) => window.__types.includes(b.type));`;
  const run = (expression) => evaluate(`(() => { ${setup}; return (${expression}); })()`);
  const describeAll = async (title) => {
    console.log(`-- ${title}`);
    console.log(await run("window.__picks().map(window.__describe).join('\\n')"));
  };
  await describeAll('opened (migrated)');
  console.log('top blocks', await run("window.__ws.getTopBlocks(true).map((b) => b.type).join(' ')"));
  await run("window.__picks().forEach((b) => { b.getField('PICK_BY').setValue('name'); })");
  await sleep(500);
  await describeAll('all set to name');
  console.log('top blocks', await run("window.__ws.getTopBlocks(true).map((b) => b.type).join(' ')"));
  await run("window.__picks().forEach((b) => { b.getField('PICK_BY').setValue('id'); })");
  await sleep(500);
  await describeAll('all set back to ID');
  console.log('-- new blocks');
  console.log(await run(`window.__types.map((type) => {
    const b = window.__ws.newBlock(type); b.initSvg(); b.render();
    const name = window.__describe(b);
    b.getField('PICK_BY').setValue('id');
    const id = window.__describe(b);
    b.getField('PICK_BY').setValue('name');
    const back = window.__describe(b);
    b.dispose();
    return name + '\\n  ' + id + '\\n  ' + back;
  }).join('\\n')`));
  // The workspace is saved as it changes: after a reload the blocks come from local storage.
  await sleep(1500);
  const saved = await evaluate("localStorage.getItem('vcs-game-maker.workspace')");
  console.log('saved mutations', (saved.match(/<mutation pick="[a-z]+"/g) || []).length, 'PICK_BY fields', (saved.match(/name="PICK_BY">id</g) || []).length);
  await send('Page.reload', {});
  await sleep(8000);
  await describeAll('after a reload');
  for (const category of ['Data', 'Music', 'Note', 'Scene', 'Text', 'Vox', 'Animation']) {
    console.log(`flyout ${category}:`, await run(`(() => {
      const toolbox = window.__ws.getToolbox();
      const all = []; const walk = (items) => items.forEach((item) => { all.push(item); if (item.getChildToolboxItems) walk(item.getChildToolboxItems()); });
      walk(toolbox.getToolboxItems());
      const item = all.find((candidate) => candidate.getName && candidate.getName() === '${category}');
      if (!item) return 'no category';
      if (item.isCollapsible && item.isCollapsible() && item.setExpanded) item.setExpanded(true);
      toolbox.setSelectedItem(item);
      const flyout = toolbox.getFlyout();
      return flyout.getWorkspace().getTopBlocks(false).map((b) => b.type + (window.__types.includes(b.type) ? '(' + b.getFieldValue('PICK_BY') + ')' : '')).join(' ');
    })()`));
    await sleep(300);
  }
};
