// usage: node tests/browser/electronsize.cjs -> starts the desktop app (Electron, background.js, dist/index.html: run npm run build first
// for a current page) with a DevTools port, and prints the page size (innerWidth x innerHeight) and devicePixelRatio as it opens, after
// Ctrl+Shift+1 (not the hotkey: nothing changes), and after the hidden hotkey Ctrl+Shift+Alt+1 (Cmd+Shift+Option+1 on macOS), which makes
// the page 1920x1080 screen pixels (innerWidth x devicePixelRatio). The window shows on the screen while it runs; it is closed at the end.
const P = require('../lib/paths.cjs');
const {spawn} = require('child_process');
const electron = require(P.REPO + 'node_modules/electron');
const PORT = Number(process.env.PORT || 9339);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
(async () => {
  const app = spawn(electron, ['.', `--remote-debugging-port=${PORT}`], {cwd: P.REPO, stdio: 'ignore'});
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    await sleep(500);
    try {
      page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((target) => target.type === 'page');
    } catch (e) {/* not up yet */}
  }
  if (!page) {
    console.log('no page'); app.kill(); process.exit(1);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', (message) => {
    const data = JSON.parse(message.data);
    if (waiting.has(data.id)) {
      waiting.get(data.id)(data); waiting.delete(data.id);
    }
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    id += 1; waiting.set(id, resolve); ws.send(JSON.stringify({id, method, params}));
  });
  const size = async () => (await send('Runtime.evaluate', {expression: '`${innerWidth}x${innerHeight} at ${devicePixelRatio}: ${innerWidth * devicePixelRatio}x${innerHeight * devicePixelRatio} screen pixels`', returnByValue: true})).result.result.value;
  // (CDP modifiers: Alt 1, Ctrl 2, Meta 4, Shift 8.)
  const command = process.platform === 'darwin' ? 4 : 2;
  const press = async (modifiers) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await send('Input.dispatchKeyEvent', {type, modifiers, code: 'Digit1', key: '!', windowsVirtualKeyCode: 49, nativeVirtualKeyCode: 49});
    }
    await sleep(800);
  };
  await sleep(1500);
  console.log('opened', await size());
  await press(command | 8);
  console.log('after Ctrl+Shift+1', await size());
  await press(command | 8 | 1);
  console.log('after Ctrl+Shift+Alt+1', await size());
  ws.close();
  app.kill();
  process.exit(0);
})();
