import * as Blockly from 'blockly/core';

// The number inputs of a block start with a number (a shadow block, which shows even when a saved project has no block there): the default of each input.
export const numberDefaultsExtension = (defaults) => function() {
  // eslint-disable-next-line no-invalid-this
  const block = this;
  Object.entries(defaults).forEach(([name, value]) => {
    const input = block.getInput(name);
    if (input && input.connection) input.connection.setShadowState({type: 'math_number', fields: {NUM: value}});
  });
};

// A block's change handler that skips the events of scrolling, zooming, clicking, selecting and dragging the canvas (Blockly's UI events):
// they change no block, and the canvas fires a stream of them. (Called with no event, as a first run after a 0 ms wait, it runs.)
export const ignoreUiEvents = (handler) => function(event) {
  if (event && event.isUiEvent) return undefined;
  // eslint-disable-next-line no-invalid-this
  return handler.call(this, event);
};

// Registers a block extension, replacing one of the same name. The page's hot reload runs a block file again after an edit, and registering a name that
// is already registered throws: the rest of the file was then not run again, and the blocks after it kept their old definitions (a block coming out
// malformed, until the page was refreshed).
export const registerExtension = (name, init) => {
  try {
    Blockly.Extensions.register(name, init);
  } catch (e) {
    Blockly.Extensions.unregister(name);
    Blockly.Extensions.register(name, init);
  }
};
