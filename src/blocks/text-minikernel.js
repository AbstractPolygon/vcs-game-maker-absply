import * as Blockly from 'blockly/core';

import {COLOR_ICON, TEXT_ICON} from './icon';
import {buildTextStringOptions} from './text-strings';
import {PICK_BY, appendIdInput, isIdMode, nameOrIdMixin, pickByField} from './name-or-id';
import {projectIs7800} from '../utils/console';
import {useTextFramesStorage} from '../hooks/project';
import {processTextFramesStorageDefaults} from '../utils/text-frames-7800';

// Was '#795548' - identical (down to the exact RGB triplet) to Data's
// 'rgb(121, 85, 72)', making Text and Data blocks indistinguishable by
// colour alone. Indigo isn't used anywhere else in the app's palette (see
// blocks/*.js: purple, red, blue, background's orange, score's orange-red,
// data's brown, sound's magenta, sprites' teal, event's teal, comment's
// blue-grey).

// A message longer than the Text tab's "Max characters to display at
// once" setting (see resolveTextMaxDisplayWidth in blocks/text-strings.js)
// always auto-scrolls, regardless of which "Show text" block shows it (see
// generators/bbasic/text-minikernel.js's  encodeMessageRow) - the three
// "..._scroll" block variants below just add speed/pause fields to tune
// that, using DEFAULT_SCROLL_SPEED/DEFAULT_SCROLL_PAUSE otherwise (see
// their  use in generators/bbasic/text-minikernel.js).
const appendScrollInputs = (block) => {
  block.appendValueInput('SCROLL_SPEED')
      .setCheck('Number')
      .appendField('every');
  block.appendDummyInput().appendField('frames,');
  block.appendValueInput('SCROLL_PAUSE')
      .setCheck('Number')
      .appendField('wait');
  block.appendDummyInput().appendField('at limits');
  block.appendDummyInput()
      .appendField(new Blockly.FieldCheckbox('FALSE'), 'START_AT_END')
      .appendField('start at end');
  block.setInputsInline(true);
};

// The message: picked from the entries defined on the Text tab by name, or
// by a number expression (a variable, computed value, or literal) - the
// number is the message's position on the Text tab (1 = the first message
// listed there, 2 = the second, and so on), so the message shown can be
// picked at runtime instead of always being the same fixed one. The name
// dropdown is backed by a function: that lets Blockly rebuild the option
// list every time the dropdown opens, so messages added, renamed or deleted
// on the Text tab show up without reloading the page (same reasoning as
// data_get_element's TABLE dropdown in blocks/data.js).
const pickText = nameOrIdMixin({
  name: (block) => block.appendDummyInput('TEXT_NAME').appendField(new Blockly.FieldDropdown(buildTextStringOptions), 'TEXT_ID'),
  id: (block) => appendIdInput(block, 'VALUE', 1),
});
const appendTextPick = (block, input) => {
  input.appendField(pickByField(), PICK_BY);
  block.updatePick_('name');
};

// Shows a message using the Text Minikernel (a five-line message drawn in
// place of the score digits - see generators/bbasic/text-minikernel.js).
Blockly.Blocks['text_minikernel_show_named'] = {
  ...pickText,
  init: function() {
    appendTextPick(this, this.appendDummyInput('PICK').appendField(`${TEXT_ICON} Show text`));
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('text_minikernel_blocks');
    this.setTooltip(() => (isIdMode(this) ? 'Shows the Text tab message at this position (1 is the first).' :
        'Shows a Text tab message in place of the score.'));
  },
};

// Same message picking as text_minikernel_show_named above, but puts just
// that entry's  FIRST line on the chosen row (1 or 2) - the OTHER row always
// comes out blank, same "no way to update just one row" limitation as
// text_minikernel_show_row (see its  comment). Only the first line is
// ever used here (no word-wrap/"Wrap to line 2"/scrolling) - for an entry
// that needs more than a single row's worth of text, use plain "Show text"
// instead. By ID, ROW=2 costs extra ROM (a second, parallel copy of every
// Text tab entry's  first line - see generateTextRow2OffsetsTable's
// comment in generators/bbasic/text-minikernel.js) - ROW=1 doesn't, since
// an entry's row 1 IS its  first line already.
Blockly.Blocks['text_minikernel_show_named_row'] = {
  ...pickText,
  init: function() {
    appendTextPick(this, this.appendDummyInput('PICK')
        .appendField(`${TEXT_ICON} Show text row`)
        .appendField(new Blockly.FieldDropdown([['1', '1'], ['2', '2']]), 'ROW'));
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('text_minikernel_blocks');
    this.setTooltip(() => (isIdMode(this) ? 'Shows the first line of the Text tab message at this position on row 1 or 2.' :
        'Shows the first line of a Text tab message on row 1 or 2.'));
  },
};

// Same message-picking rules as text_minikernel_show_named above, with
// SCROLL_SPEED/SCROLL_PAUSE fields added (see appendScrollInputs) to tune
// the scroll that entry gets automatically if it's too long to fit
// statically - a separate block, rather than the two extra fields just
// being added onto text_minikernel_show_named directly, so a project that
// never needs to tune scrolling never has to look at (or account for) those
// fields at all. By ID, which message this ends up showing isn't known
// until runtime, so whether it scrolls (and how far) is also resolved at
// runtime, from a small lookup table generated alongside text_strings
// itself (see generateTextOffsetTables in generators/bbasic/text-scroll.js)
// - the scroll speed/pause fields still apply at compile time, since those
// aren't part of what the runtime lookup needs to resolve.
Blockly.Blocks['text_minikernel_show_named_scroll'] = {
  ...pickText,
  init: function() {
    appendTextPick(this, this.appendDummyInput('PICK').appendField(`${TEXT_ICON} Scroll text`));
    appendScrollInputs(this);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('text_minikernel_blocks');
    this.setTooltip(() => (isIdMode(this) ? 'Shows the Text tab message at this position, scrolling at a set speed.' :
        'Shows a Text tab message, scrolling at a set speed.'));
  },
};

// The Atari 7800's Show text (a 7800 project's toolbox has it in place of the 2600's): a Text tab message, by name or by its place in
// the list, on a row of the screen the block picks (a zone, 0 the top); a message wrapped to line 2 takes the row under it too (see
// generators/b7800/text.js).
Blockly.Blocks['text_7800_show'] = {
  ...pickText,
  init: function() {
    appendTextPick(this, this.appendDummyInput('PICK').appendField(`${TEXT_ICON} Show text`));
    this.appendValueInput('ROW').setCheck('Number').appendField('at row');
    this.appendValueInput('X').setCheck('Number').appendField('x');
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('text_minikernel_blocks');
    this.setTooltip(() => (isIdMode(this) ? 'Shows the Text tab message at this position on a row of the screen, at x.' :
        'Shows a Text tab message on a row of the screen, at x.'));
  },
};

Blockly.defineBlocksWithJsonArray([
  // The Atari 7800's: clears the text of one row (see text_7800_show above); Clear text clears every row.
  {
    'type': 'text_7800_clear_row',
    'message0': `${TEXT_ICON} Clear text at row %1`,
    'args0': [{'type': 'input_value', 'name': 'ROW', 'check': 'Number'}],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Clears the text on a row of the screen.',
  },
  // Shows a message using the Text Minikernel. Free-typed here rather than
  // picked from a list: the generator registers whatever's typed into a
  // shared, deduplicated message table at compile time, so any text works
  // without a separate "define your messages first" step - see
  // "Show text" (text_minikernel_show_named above) for the named-entry
  // version backed by the Text tab.
  {
    'type': 'text_minikernel_show',
    'message0': `${TEXT_ICON} Show text %1`,
    'args0': [
      {
        'type': 'field_input',
        'name': 'TEXT',
        'text': 'HELLO WORLD!',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Shows a message in place of the score.',
  },
  // Sets ONE row directly (row 1 or row 2, picked from the dropdown) rather
  // than a whole message - the OTHER row always comes out blank (see
  // generators/bbasic/text-minikernel.js's  registerFreeTypedRowMessage):
  // this always compiles in a real 2-row entry with the chosen row set to
  // TEXT and the other row set to spaces, since the Text Minikernel's
  // row 2 is always read from a fixed offset right after row 1 (text12b.asm's
  // "textkernel2ndrow") - there's no way to update just one row while
  // leaving whatever the OTHER row currently shows untouched.
  {
    'type': 'text_minikernel_show_row',
    'message0': `${TEXT_ICON} Show text row %1 %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'ROW',
        'options': [['1', '1'], ['2', '2']],
      },
      {
        'type': 'field_input',
        'name': 'TEXT',
        'text': 'HELLO WORLD!',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Shows text on row 1 or 2 in place of the score.',
  },
  // Clears whatever message is currently shown, without displaying a new
  // one - equivalent to "Show text" with an empty message, but reads clearer
  // at the call site.
  {
    'type': 'text_minikernel_clear',
    'message0': `${TEXT_ICON} Clear text`,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Clears the displayed text.',
  },
  // Used after any of the blocks that show text (by name, by ID, scrolling, with several rows, one row...): the text is cleared
  // again once the frames have passed.
  {
    'type': 'text_minikernel_clear_after',
    'message0': `${TEXT_ICON} Clear text after %1 frames`,
    'args0': [{'type': 'input_value', 'name': 'FRAMES', 'check': 'Number'}],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Clears the text after this many frames (60 is about a second).',
  },
  // Used after a block that shows text: the text blinks (off and on again) at the Text tab's Blink speed, forever or a number of times, and
  // then stays shown or is cleared.
  {
    'type': 'text_minikernel_blink',
    'message0': `${TEXT_ICON} Blink text %1 forever, or %2 times, then clear text %3`,
    'args0': [
      {'type': 'field_checkbox', 'name': 'FOREVER', 'checked': true},
      {'type': 'input_value', 'name': 'TIMES', 'check': 'Number'},
      {'type': 'field_checkbox', 'name': 'CLEAR', 'checked': false},
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Blinks the text, forever or a number of times.',
  },
  // Runs the blocks inside once, in the frame after a Blink text block with a number of blinks has finished them.
  {
    'type': 'text_minikernel_blink_done',
    'message0': `${TEXT_ICON} When text blinking is done`,
    'message1': '%1',
    'args1': [{'type': 'input_statement', 'name': 'DO'}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Runs the blocks inside once after the text has stopped blinking.',
  },
  {
    'type': 'text_minikernel_set_color',
    'message0': `${COLOR_ICON} Text set %1 color to %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'ROW',
        'options': [['row 1', '1'], ['row 2', '2'], ['both', 'both']],
      },
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Sets the color of the text.',
  },
  {
    'type': 'text_minikernel_change_color',
    'message0': `${COLOR_ICON} Text change %1 color by %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'ROW',
        'options': [['row 1', '1'], ['row 2', '2'], ['both', 'both']],
      },
      {
        'type': 'input_value',
        'name': 'VALUE',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Adds a number to the text color, for color cycling.',
  },
  {
    'type': 'text_minikernel_set_background',
    'message0': `${COLOR_ICON} Text set background color to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Sets the background color of the text rows.',
  },
  {
    'type': 'text_minikernel_set_cursor_color',
    'message0': `${COLOR_ICON} Text set scroll cursor color to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Sets the color of the scroll cursor.',
  },
  {
    'type': 'text_minikernel_set_end_icon_color',
    'message0': `${COLOR_ICON} Text set end icon color to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Sets the color of the "end of message" icon.',
  },
  // Runtime on/off switch for the scroll cursor (Text tab's "Show a
  // scroll cursor" switch) - a single block with a dropdown, matching
  // text_minikernel_scroll_control's "one flag write, several named
  // choices" shape below, rather than two separate "show"/"hide" blocks.
  // Hidden means neither the up/down arrows nor the "end of message" icon
  // ever draw, regardless of whether the currently shown message actually
  // has more to scroll to - visible restores the normal behavior of each
  // showing exactly when it otherwise would.
  {
    'type': 'text_minikernel_scroll_cursor_visible',
    'message0': `${TEXT_ICON} Text scroll cursor %1`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'ACTION',
        'options': [['show', 'show'], ['hide', 'hide']],
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Shows or hides the scroll cursor.',
  },
  // Fades TextColor toward a target - same shared mechanism as Background's
  // "Fade color to" (see blocks/background.js's  fade var-name
  // helpers and generateBackgroundFadeChecks in generators/bbasic/
  // background.js, both now generalized past just COLUBK/COLUPF), just
  // always targeting TextColor rather than offering a register choice.
  // Fire-and-forget, same as Background's  version: triggering this once
  // keeps the color stepping toward the target every frame afterward by itself,
  // only while the Text Minikernel is in use elsewhere in the project.
  {
    'type': 'text_minikernel_fade_to',
    'message0': `${TEXT_ICON} Fade Text ${COLOR_ICON} color to %1 over %2 frames`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
      {
        'type': 'input_value',
        'name': 'FRAMES',
        'check': 'Number',
      },
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Fades the text color toward a color over about this many frames.',
  },
  // A single comparison against the shared scroll offset/max (see
  // generateTextScrollAdvance in generators/bbasic/text-minikernel.js) -
  // true at the moment a scrolling message has reached (and is pausing at)
  // the chosen end, false the rest of the time, including for a message
  // that never needed to scroll in the first place (offset and max are both
  // 0 then, so "Left" reads true and "Right" reads false at every frame -
  // the "already all the way left" state a non-scrolling message is always
  // in).
  // Runtime control over the shared scroll state (see generateTextScrollAdvance
  // in generators/bbasic/text-scroll.js) - a single block with a dropdown
  // rather than five separate blocks, since they're all just one flag/reset
  // write apiece and share the exact same "which action" shape.
  //
  // Start/Unpause both just clear the paused flag - Start reads better at a
  // call site meant to kick scrolling off (e.g. right after a "Show text"
  // call that intentionally left it paused), Unpause reads better paired
  // with a "Pause" earlier in the same logic, but they do the same thing.
  //
  // Stop freezes the message at its  start (offset 0) and pauses it
  // there - Restart resets to offset 0 too, but leaves it running (and
  // waits the "pause at limits" duration before its first step, the same
  // as a genuinely new message - see buildTextScrollSetupLines'
  // comment in text-scroll.js).
  {
    'type': 'text_minikernel_scroll_control',
    'message0': `${TEXT_ICON} Text scroll %1`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'ACTION',
        'options': [
          ['Start', 'start'],
          ['Pause', 'pause'],
          ['Unpause', 'unpause'],
          ['Stop', 'stop'],
          ['Restart', 'restart'],
        ],
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Starts, pauses, stops or restarts the scrolling message.',
  },
  {
    'type': 'text_minikernel_scroll_at',
    'message0': `${TEXT_ICON} Is text scroll at %1 ?`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'SIDE',
        'options': [['Left', 'left'], ['Right', 'right']],
      },
    ],
    'output': 'Boolean',
    'style': 'text_minikernel_blocks',
    'tooltip': 'True while the message is paused at this end of its scroll.',
  },
  {
    'type': 'text_minikernel_end_icon_visible',
    'message0': `${TEXT_ICON} End of text?`,
    'output': 'Boolean',
    'style': 'text_minikernel_blocks',
    'tooltip': 'True when there is nothing more to scroll down to.',
  },
  // Moves the currently shown message up/down one or two lines at a time
  // whenever its  text (the Text tab's  multi-line field) is more than
  // 2 lines - works regardless of whether "Wrap to line 2" is on: that
  // toggle only decides whether line 2 draws automatically without
  // scrolling, not whether a message's  overflow text is split into real,
  // separate lines at all (a long message always word-wraps into more than
  // one line, on or off). Distinct from the "Text scroll" blocks above
  // (which move a single line horizontally, character by character) - these
  // move vertically, whole lines at a time. Harmless no-ops on a message
  // with 2 or fewer lines, or one shown via a "(scrolling)" block.
  {
    'type': 'text_minikernel_line_scroll_up',
    'message0': `${TEXT_ICON} Scroll text lines up %1`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'LINES',
        'options': [['1 line', '1'], ['2 lines', '2']],
      },
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Moves the message up one or two lines.',
  },
  {
    'type': 'text_minikernel_line_scroll_down',
    'message0': `${TEXT_ICON} Scroll text lines down %1`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'LINES',
        'options': [['1 line', '1'], ['2 lines', '2']],
      },
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'text_minikernel_blocks',
    'tooltip': 'Moves the message down one or two lines.',
  },
]);

// Free-typed version of text_minikernel_show_named_scroll above - see
// text_minikernel_show's  comment for why free-typed text gets its
// block instead of a Text tab entry.
Blockly.Blocks['text_minikernel_show_scroll'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${TEXT_ICON} Scroll text`)
        .appendField(new Blockly.FieldTextInput('HELLO WORLD!'), 'TEXT');
    appendScrollInputs(this);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setStyle('text_minikernel_blocks');
    this.setTooltip('Shows a message in place of the score, scrolling at a set speed.');
  },
};

// In a 7800 project, Show text, Scroll text and Scroll text by name or number put the text on a row of the screen (0 the top, as Show
// text at row does), its left side at x (asked 2026-12-20: text anywhere on the screen; no number: in the middle): the blocks get the
// row and the x (see generators/b7800/text.js).
['text_minikernel_show', 'text_minikernel_show_scroll', 'text_minikernel_show_named_scroll'].forEach((type) => {
  const {init} = Blockly.Blocks[type];
  Blockly.Blocks[type].init = function() {
    init.call(this);
    if (!projectIs7800()) return;
    this.appendValueInput('ROW').setCheck('Number').appendField('at row');
    this.appendValueInput('X').setCheck('Number').appendField('x');
    this.setInputsInline(true);
  };
});

// Works exactly like background_fade_finished (see blocks/background.js's
// comment - same shared bit/flag machinery, same "fires once, regardless
// of fade direction, never late" behavior), just always targeting TextColor
// rather than offering a register choice - same reasoning as
// text_minikernel_fade_to above: there's only one possible text color
// register.
Blockly.Blocks['text_minikernel_fade_finished'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${TEXT_ICON} When Text ${COLOR_ICON} color has finished fading`);
    this.appendStatementInput('DO');
    this.setPreviousStatement(true);
    this.setNextStatement(true);
    this.setStyle('text_minikernel_blocks');
    this.setTooltip('Runs once when a "Fade text color" reaches its color.');
  },
};

// The text box of a second console project (asked 2026-12-20: "a text box with a resizable frame that can be created by graphics"): one
// box at a time, a frame of the Text tab's Text Box Frames round a message that wraps to its width (generators/b7800/text.js). Its x is
// in color clocks (0 to 159), its row a zone (0 the top), its width in characters of the tiles and its height in rows, the frame's
// included. The box is the text area: the line scroll blocks, the scroll cursor and Clear text work on its message.
export const buildTextFrameOptions = () => {
  try {
    const {frames} = processTextFramesStorageDefaults(useTextFramesStorage());
    return frames.length ? frames.map(({id, name}) => [name || `Frame ${id}`, `${id}`]) : [['(no frames yet)', '1']];
  } catch (e) {
    console.error('Failed to list text frame options', e);
    return [['Error', '1']];
  }
};
const appendBoxPlace = (block) => {
  block.appendValueInput('X').setCheck('Number').appendField('at x');
  block.appendValueInput('ROW').setCheck('Number').appendField('row');
};
const appendBoxSize = (block, first) => {
  block.appendValueInput('WIDTH').setCheck('Number').appendField(first);
  block.appendValueInput('HEIGHT').setCheck('Number').appendField('height');
};
const boxStatement = (block, tooltip) => {
  block.setInputsInline(true);
  block.setPreviousStatement(true, null);
  block.setNextStatement(true, null);
  block.setStyle('text_minikernel_blocks');
  block.setTooltip(tooltip);
};
Blockly.Blocks['text_7800_box_show'] = {
  init: function() {
    this.appendDummyInput().appendField(`${TEXT_ICON} Show text box`).appendField(new Blockly.FieldDropdown(buildTextFrameOptions), 'FRAME');
    appendBoxPlace(this);
    appendBoxSize(this, 'width');
    boxStatement(this, 'Draws a text box in a Text tab frame at x and row, this many characters across and rows down.');
  },
};
Blockly.Blocks['text_7800_box_move'] = {
  init: function() {
    this.appendDummyInput().appendField(`${TEXT_ICON} Move text box`);
    appendBoxPlace(this);
    boxStatement(this, 'Moves the text box to x and row.');
  },
};
Blockly.Blocks['text_7800_box_resize'] = {
  init: function() {
    this.appendDummyInput().appendField(`${TEXT_ICON} Resize text box to`);
    appendBoxSize(this, 'width');
    boxStatement(this, 'Resizes the text box.');
  },
};
Blockly.Blocks['text_7800_box_hide'] = {
  init: function() {
    this.appendDummyInput().appendField(`${TEXT_ICON} Hide text box`);
    boxStatement(this, 'Stops drawing the text box and its message.');
  },
};
Blockly.Blocks['text_7800_box_text'] = {
  ...pickText,
  init: function() {
    appendTextPick(this, this.appendDummyInput('PICK').appendField(`${TEXT_ICON} Show text`));
    this.appendDummyInput().appendField('in text box');
    boxStatement(this, () => (isIdMode(this) ?
      'Shows the Text tab message at this position in the text box.' :
      'Shows a Text tab message in the text box, wrapped to its width.'));
  },
};
