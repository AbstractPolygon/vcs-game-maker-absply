import * as Blockly from 'blockly/core';

import {COLOR_ICON, SCORE_ICON} from './icon';
import {registerExtension, numberDefaultsExtension} from './extension';

registerExtension('score_timer_set_defaults', numberDefaultsExtension({MIN: 1, SEC: 30, TENTHS: 0}));

// The score is six digits, numbered left to right.
const SCORE_DIGIT_OPTIONS = [...Array(6).keys()].map((n) => [`${n + 1}`, `${n + 1}`]);

// The byte "Score Bar units" counts the bits of when it is inside a custom function (temp1 to temp6 hold the arguments there).
export const scoreBarUnitsVarName = () => 'scoreBarUnits';
// The same for the Score left and Score right value blocks (the two values and the digit being added, when they are read inside a Function).
export const scoreSideValueVarName = (name) => `scoreSideValue${name}`;
// The same for "Score line colors: set hue", which holds the hue it works out there.
export const scoreLineHueVarName = () => 'scoreLineHue';

const SCORE_BAR_OPTIONS = [
  ['1', 'pfscore1'],
  ['2', 'pfscore2'],
];

Blockly.defineBlocksWithJsonArray([
  // Block for the score getter.
  {
    'type': `score_get`,
    'message0': `${SCORE_ICON} Score`,
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': `Reads the score`,
  },
  // Block for the score setter.
  {
    'type': `score_set`,
    'message0': `${SCORE_ICON} Score set to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': `Updates the score`,
  },
  // Two score layouts at once: shows another of the layouts the project names.
  {
    'type': 'score_layout_set',
    'message0': `${SCORE_ICON} Set score layout to %1`,
    'args0': [{'type': 'field_dropdown', 'name': 'LAYOUT', 'options': [['one score', 'normal'], ['3 + 3 digits', '3+3'], ['4 + 2 digits', '4+2'], ['5 + 1 digits', '5+1'], ['timer', 'timer']]}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Shows the score as one 6-digit score, as two scores (not on PXE) or as the timer.',
  },
  // The score's timer (the layout Timer, M:SS.T): see generators/bbasic/score-timer.js.
  {
    'type': 'score_timer_set',
    'message0': `${SCORE_ICON} Score timer set to %1 : %2 . %3`,
    'args0': [
      {'type': 'input_value', 'name': 'MIN', 'check': 'Number'},
      {'type': 'input_value', 'name': 'SEC', 'check': 'Number'},
      {'type': 'input_value', 'name': 'TENTHS', 'check': 'Number'},
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'extensions': ['score_timer_set_defaults'],
    'tooltip': 'Minutes (0 to 9), seconds (0 to 59) and tenths of a second (0 to 9). Shown with the Timer score layout.',
  },
  {
    'type': 'score_timer_count',
    'message0': `${SCORE_ICON} Score timer %1`,
    'args0': [{'type': 'field_dropdown', 'name': 'ACTION', 'options': [['count down', 'down'], ['count up', 'up'], ['stop', 'stop']]}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Run it once: the timer goes on by itself until it is stopped or runs out.',
  },
  {
    'type': 'score_timer_get',
    'message0': `${SCORE_ICON} Score timer %1`,
    'args0': [{'type': 'field_dropdown', 'name': 'PART', 'options': [['minutes', 'minutes'], ['seconds', 'seconds'], ['tenths', 'tenths']]}],
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': 'A part of the time on the timer.',
  },
  {
    'type': 'score_timer_done',
    'message0': `${SCORE_ICON} Score timer ran out`,
    'output': 'Boolean',
    'style': 'score_blocks',
    'tooltip': 'True for one frame when the timer gets to 0:00.0 counting down, or passes 9:59.9 counting up.',
  },
  // Two score layout (Score tab): the left and right scores as numbers.
  {
    'type': 'score_left_get',
    'message0': `${SCORE_ICON} Score left`,
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': 'The left score of a two-score layout (0 to 255).',
  },
  {
    'type': 'score_right_get',
    'message0': `${SCORE_ICON} Score right`,
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': 'The right score of a two-score layout (0 to 255).',
  },
  // Two score layout (Score tab): left score.
  {
    'type': 'score_left_set',
    'message0': `${SCORE_ICON} Score left set to %1`,
    'args0': [{'type': 'input_value', 'name': 'VALUE', 'check': 'Number'}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Sets the left score of a two-score layout.',
  },
  {
    'type': 'score_left_change',
    'message0': `${SCORE_ICON} Score left change by %1`,
    'args0': [{'type': 'input_value', 'name': 'DELTA', 'check': 'Number'}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Adds to the left score of a two-score layout.',
  },
  // Two score layout (Score tab): right score.
  {
    'type': 'score_right_set',
    'message0': `${SCORE_ICON} Score right set to %1`,
    'args0': [{'type': 'input_value', 'name': 'VALUE', 'check': 'Number'}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Sets the right score of a two-score layout.',
  },
  {
    'type': 'score_right_change',
    'message0': `${SCORE_ICON} Score right change by %1`,
    'args0': [{'type': 'input_value', 'name': 'DELTA', 'check': 'Number'}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Adds to the right score of a two-score layout.',
  },
  // Block for adding to the score in place.
  {
    'type': `score_change`,
    'message0': `${SCORE_ICON} Score change by %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'DELTA',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'extensions': ['math_change_tooltip'],
  },
  // Block for choosing which of the two score fonts is drawn.
  {
    'type': `score_font_set`,
    'message0': `${SCORE_ICON} Score set font to %1`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'FONT',
        'options': [['primary', 'primary'], ['secondary', 'secondary']],
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Switches the score to the Score tab\'s primary or secondary font.',
  },
  // Block that changes the hue of the DPC+ score lines.
  {
    'type': `score_line_hue_set`,
    'message0': `${SCORE_ICON} Score line colors: set hue ${COLOR_ICON} to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'DPC+ only: sets the hue of the score lines, keeping their brightness.',
  },
  // Block that gives the score bars one flat color.
  {
    'type': `score_bar_color_set`,
    'message0': `${SCORE_ICON} Score bars: set ${COLOR_ICON} color to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Gives the score bars one color.',
  },
  // Block for the color getter.
  {
    'type': `score_color_get`,
    'message0': `${SCORE_ICON} Score ${COLOR_ICON} color`,
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': `Reads the score's color`,
  },
  // Block for the color setter.
  {
    'type': `score_color_set`,
    'message0': `${SCORE_ICON} Score set ${COLOR_ICON} color to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': `Updates the score's color`,
  },
  // Block for fading the score's color - same mechanism as Background's
  // "Fade color to" (see blocks/background.js's  fade var-name helpers
  // and generateBackgroundFadeChecks in generators/bbasic/background.js,
  // both now generalized past just COLUBK/COLUPF), just always targeting
  // scorecolor rather than offering a register choice - there's only one
  // possible score color register. Fire-and-forget, same as Background's
  // version: triggering this once keeps the color stepping toward the
  // target every frame afterward by itself.
  {
    'type': `score_fade_to`,
    'message0': `${SCORE_ICON} Fade Score ${COLOR_ICON} color to %1 over %2 frames`,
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
    'style': 'score_blocks',
    'tooltip': 'Fades the score color toward a color over about this many frames.',
  },
  // Block for flashing the score's color: the color alternates with the one the score had, every so many frames, a number of times.
  {
    'type': `score_flash`,
    'message0': `${SCORE_ICON} Flash Score %1 ${COLOR_ICON} color to %2 every %3 frames, %4 times`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'TARGET',
        'options': [['digits', 'digits'], ['bars', 'bars'], ['digits and bars', 'both']],
      },
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
      {
        'type': 'input_value',
        'name': 'FRAMES',
        'check': 'Number',
      },
      {
        'type': 'input_value',
        'name': 'TIMES',
        'check': 'Number',
      },
    ],
    'inputsInline': true,
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Flashes the score digits, bars or both in a color.',
  },
  // Block for the background color setter - only takes effect when the
  // project also uses the Text Minikernel (see generators/bbasic/score.js's
  // generator): the standard score bar has no runtime-settable
  // background color at all, only the Text Minikernel's "minikernel"
  // subroutine reads scorebkcolor.
  {
    'type': `score_bk_color_set`,
    'message0': `${SCORE_ICON} Score set background ${COLOR_ICON} color to %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Sets the score row\'s background color (with the Text Minikernel).',
  },
  // Block for adding to the score's color in place.
  {
    'type': `score_color_change`,
    'message0': `${SCORE_ICON} Score change ${COLOR_ICON} color by %1`,
    'args0': [
      {
        'type': 'input_value',
        'name': 'DELTA',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'extensions': ['math_change_tooltip'],
  },
  // Block for a single score digit getter.
  {
    'type': `score_digit_get`,
    'message0': `${SCORE_ICON} Score digit %1`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'DIGIT',
        'options': SCORE_DIGIT_OPTIONS,
      },
    ],
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': 'Reads a score digit, counting from the left.',
  },
  // Block for a single score digit setter.
  {
    'type': `score_digit_set`,
    'message0': `${SCORE_ICON} Score digit %1 set to %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'DIGIT',
        'options': SCORE_DIGIT_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'VALUE',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Sets a score digit, counting from the left.',
  },
  // Two score digits from a decimal counter (decimal_set in blocks/bit.js): its byte is two score digits as it is.
  {
    'type': 'score_digits_decimal_set',
    'message0': `${SCORE_ICON} Score digits %1 show decimal counter %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'PAIR',
        'options': [['1 and 2', '0'], ['3 and 4', '1'], ['5 and 6', '2']],
      },
      {
        'type': 'field_variable',
        'name': 'VAR',
        'variable': 'counter',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Shows a decimal counter in two score digits.',
  },
  // Block for changing a single score digit in place.
  {
    'type': `score_digit_change`,
    'message0': `${SCORE_ICON} Score digit %1 change by %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'DIGIT',
        'options': SCORE_DIGIT_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'DELTA',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Adds to a score digit, without carrying.',
  },
  // Block for the score bar getter.
  {
    'type': `score_bar_get`,
    'message0': `${SCORE_ICON} Score Bar %1`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
    ],
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': `Reads the binary pattern (style) of a playfield score bar`,
  },
  // Block for the number of units a score bar shows.
  {
    'type': `score_bar_units`,
    'message0': `${SCORE_ICON} Score Bar %1 units`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
    ],
    'output': 'Number',
    'style': 'score_blocks',
    'tooltip': 'How many units a score bar shows (0 to 8).',
  },
  // Block for the score bar setter.
  {
    'type': `score_bar_set`,
    'message0': `${SCORE_ICON} Score Bar %1 set to %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'VALUE',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Sets a score bar\'s pattern of 8 pixels.',
  },
  // Block for adding to a score bar in place.
  {
    'type': `score_bar_change`,
    'message0': `${SCORE_ICON} Score Bar %1 change by %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'DELTA',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'extensions': ['math_change_tooltip'],
  },
  // Block for setting a score bar as a plain "N units filled" health bar,
  // instead of a raw binary pattern.
  {
    'type': `score_bar_set_health`,
    'message0': `${SCORE_ICON} Score Bar %1 set health to %2 (0-8)`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'VALUE',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Fills a score bar with a solid block this wide (0 to 8).',
  },
  // Block for setting a score bar as a plain "N lives" dot indicator,
  // instead of a raw binary pattern.
  {
    'type': `score_bar_set_lives`,
    'message0': `${SCORE_ICON} Score Bar %1 set lives to %2 (0-4)`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'VALUE',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Fills a score bar with this many dots (0 to 4).',
  },
  // Block for changing a health-style score bar by a number of units.
  {
    'type': `score_bar_change_health`,
    'message0': `${SCORE_ICON} Score Bar %1 change health by %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'DELTA',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Grows or shrinks a health bar.',
  },
  // Block for changing a lives-style score bar by a number of dots.
  {
    'type': `score_bar_change_lives`,
    'message0': `${SCORE_ICON} Score Bar %1 change lives by %2`,
    'args0': [
      {
        'type': 'field_dropdown',
        'name': 'VAR',
        'options': SCORE_BAR_OPTIONS,
      },
      {
        'type': 'input_value',
        'name': 'DELTA',
        'check': 'Number',
      },
    ],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'score_blocks',
    'tooltip': 'Adds or removes dots on a lives bar.',
  },
]);

// Works exactly like background_fade_finished (see blocks/background.js's
// comment - same shared bit/flag machinery, same "fires once, regardless
// of fade direction, never late" behavior), just always targeting
// scorecolor rather than offering a register choice - same reasoning as
// score_fade_to above: there's only one possible score color register.
Blockly.Blocks['score_fade_finished'] = {
  init: function() {
    this.appendDummyInput()
        .appendField(`${SCORE_ICON} When Score ${COLOR_ICON} color has finished fading`);
    this.appendStatementInput('DO');
    this.setPreviousStatement(true);
    this.setNextStatement(true);
    this.setStyle('score_blocks');
    this.setTooltip('Runs once when a "Fade score color" reaches its color.');
  },
};
