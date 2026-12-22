// Steps for cdp2c.cjs (pinprobe): on the Sprites tab of a short window, scrolled, the folder row's top against its scroll container's
// and whether it is marked pinned (hooks/pinned-toolbar.js usePinnedFolders).
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 350, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/' + (process.env.TAB || 'player')});
  await sleep(15000);
  for (const step of [0, 60, 200]) {
    console.log(step, await evaluate(`(() => { const c = document.querySelector('.v-main .editor-container'); c.scrollTop = ${step};
      return new Promise((done) => setTimeout(() => { const f = c.querySelector('[class*="-folder-toolbar"]');
        done(JSON.stringify({scrollTop: c.scrollTop, scrollHeight: c.scrollHeight, client: c.clientHeight, cTop: c.getBoundingClientRect().top,
          fTop: f && f.getBoundingClientRect().top, cls: f && f.className, pad: f && getComputedStyle(f).paddingTop})); }, 600)); })()`));
  }
};
