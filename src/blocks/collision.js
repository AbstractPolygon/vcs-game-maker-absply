import * as Blockly from 'blockly/core';

import {PLAYER_ICON, MISSILE_ICON, BALL_ICON, PLAYFIELD_ICON} from './icon';
import {useConfigurationStorage} from '../hooks/project';
import {playerCount} from '../utils/pxe';
import {projectSpriteWord} from '../utils/console';

// (Player 0 and 1: Sprite 0 and 1 on a 7800 project, utils/console.js spriteWordOf.)
const spriteOption = (n, value) => [`${PLAYER_ICON} ${projectSpriteWord()} ${n}`, value];
const objectOptions = [
  [MISSILE_ICON + ' Missile 0', 'missile0'],
  [MISSILE_ICON + ' Missile 1', 'missile1'],
  [BALL_ICON + ' Ball', 'ball'],
  [PLAYFIELD_ICON + ' Playfield', 'playfield'],
];
const options = () => [spriteOption(0, 'player0'), spriteOption(1, 'player1'), ...objectOptions];

// The DPC+ kernel's extra sprites (Player 2 to 9, and 10 to 16 on PXE) are offered too.
const collisionOptions = function() {
  const count = playerCount(((useConfigurationStorage() || {}).value || {}));
  if (count <= 2) return options();
  const extra = Array.from({length: count - 2}, (_, i) => spriteOption(i + 2, 'player' + (i + 2)));
  return [...options().slice(0, 2), ...extra, [PLAYER_ICON + ' Pool sprite', 'playerpool'], [PLAYER_ICON + ' Any pool sprite', 'playerpoolany'], [PLAYER_ICON + ' All pool sprites', 'playerpoolall'], ...objectOptions];
};

// The part of a sprite the playfield box test looks at: all of it, or only its bottom 8 lines (as wide as the sprite, double and quad wide included).
const BOX_MODE_OPTIONS = [['whole sprite', 'whole'], ['8x8', 'feet'], ['8x4', 'feet4'], ['8x2', 'feet2']];

// The "Check bounding box collision with Playfield" / "Bounding box
// collision result" block pair (predictive software box collision, with
// per-axis sliding) was removed here for now - every design tried (full
// software prediction, TIA hardware collision, a hand-written 6502
// rewrite) ran into a serious, unresolved correctness or toolchain problem
// (screen roll, the player getting stuck in a wall, or "asm...end" blocks
// breaking compilation project-wide - see git history on this file and on
// generators/bbasic/collision.js for the full account).
Blockly.defineBlocksWithJsonArray([
  // Block for the getter.
  {
    'type': `collision_get`,
    'message0': `Collided %1 and %2 %3 use box %4`,
    'args0': [
      {
        'type': 'field_pool_dropdown',
        'name': 'VAR0',
        'options': () => [anySpriteOption, playerSpritesOption(), ...collisionOptions()],
      },
      {
        'type': 'field_pool_dropdown',
        'name': 'VAR1',
        'options': collisionOptions,
      },
      {
        'type': 'field_checkbox',
        'name': 'BOX',
        'checked': false,
      },
      {'type': 'field_dropdown', 'name': 'BOXMODE', 'options': BOX_MODE_OPTIONS},
    ],
    'output': 'Boolean',
    'style': 'general_blocks',
    'tooltip': 'True when the two objects touch. "Use box" tests the sprite\'s whole box.',
  },
]);

// The When ... collide block takes the objects of the Collided block, and its box setting (a pool sprite is left out: its copies would share the bits of the block).
const collisionWhenOptions = () => collisionOptions().filter((option) => !/pool/.test(option[1]));
// The first object of the Collided and When ... collide blocks can be any sprite (see generators/bbasic/collision-names.js).
const anySpriteOption = [PLAYER_ICON + ' Any sprite', 'any'];
// And only the players (not the missiles or the ball): on a 7800 project the numbered sprites.
const playerSpritesOption = () => [PLAYER_ICON + (projectSpriteWord() === 'Sprite' ? ' Numbered sprites' : ' Player sprites'), 'anyplayer'];
Blockly.defineBlocksWithJsonArray([
  {
    'type': 'collision_when',
    'message0': 'When %1 and %2 collide %3 use box %4',
    'args0': [
      {'type': 'field_dropdown', 'name': 'VAR0', 'options': () => [anySpriteOption, playerSpritesOption(), ...collisionWhenOptions()]},
      {'type': 'field_dropdown', 'name': 'VAR1', 'options': () => collisionWhenOptions().slice(1).concat(collisionWhenOptions().slice(0, 1))},
      {'type': 'field_checkbox', 'name': 'BOX', 'checked': false},
      {'type': 'field_dropdown', 'name': 'BOXMODE', 'options': BOX_MODE_OPTIONS},
    ],
    'message1': '%1',
    'args1': [{'type': 'input_statement', 'name': 'DO'}],
    'previousStatement': null,
    'nextStatement': null,
    'style': 'general_blocks',
    'tooltip': 'Runs the blocks inside once when two objects start to touch.',
  },
]);

// The sprites the Jump block can move: the players, the missiles and the ball.
const jumpSpriteOptions = function() {
  return [...playerOptions(), [PLAYER_ICON + ' Missile 0', 'missile0'], [PLAYER_ICON + ' Missile 1', 'missile1'],
    [PLAYER_ICON + ' Ball', 'ball']];
};

const playerOptions = function() {
  const count = playerCount(((useConfigurationStorage() || {}).value || {}));
  return [...Array.from({length: count}, (_, i) => spriteOption(i, String(i))), ...(count > 2 ? [[PLAYER_ICON + ' Pool sprite', 'pool'], [PLAYER_ICON + ' All pool sprites', 'poolall']] : [])];
};

// Undo last move: place it ahead of the blocks that move the player in an event. It saves where the player is; once the blocks have run
// (and before the Jump block moves its players) the player's box, its full width and height whatever pixels are lit in it, is tested against
// the playfield with the software box test of generators/bbasic/pf-box.js. A box in a lit pixel takes back as much of the move as it needs: the
// move along the axis that moved, or when both moved the x if the old x with the new y is clear, else the y if the new x with the old y is,
// else both. So the player slides along any side of the playfield and is never drawn in it. The frames setting is from the older version of
// the block, which read the hardware collision flag a frame late.
const buildCollisionCheckBlock = () => ({
  'type': 'collision_check_position',
  'message0': `${PLAYER_ICON} Undo last move for %1 if it collided with Playfield, going back %2 using the %3`,
  'args0': [
    {'type': 'field_pool_dropdown', 'name': 'PLAYER', 'options': playerOptions},
    {'type': 'field_dropdown', 'name': 'FRAMES', 'options': [['1 frame', '1'], ['2 frames', '2']]},
    {'type': 'field_dropdown', 'name': 'BOXMODE', 'options': BOX_MODE_OPTIONS},
  ],
  'previousStatement': null,
  'nextStatement': null,
  'style': 'general_blocks',
  'tooltip': 'Keeps the player out of the playfield, sliding along walls, floors and ceilings. Put it before the moves.',
});

// A jump for a player, with gravity and landing on the pixels of the playfield (see generators/bbasic/collision.js). It goes inside an if
// block (with a joystick block, say): running it makes the player jump. A project that has one also has gravity: every frame the player
// is moved up and down by the jump and by gravity, and stopped on top of a lit pixel of the playfield. The numbers are sockets, for the
// blocks of the Math category and variables, and are taken when the block runs.
const buildPlatformerBlock = () => ({
  'type': 'sprite_platformer',
  'message0': `${PLAYER_ICON} Platform %1 jump speed %2 gravity %3 max fall speed %4 allow %5 multi-jump up to %6 jumps %7 stop at walls left and right`,
  'args0': [
    {'type': 'field_pool_dropdown', 'name': 'PLAYER', 'options': jumpSpriteOptions},
    {'type': 'input_value', 'name': 'SPEED', 'check': 'Number'},
    {'type': 'input_value', 'name': 'GRAVITY', 'check': 'Number'},
    {'type': 'input_value', 'name': 'MAXFALL', 'check': 'Number'},
    {'type': 'field_checkbox', 'name': 'MULTI', 'checked': false},
    {'type': 'input_value', 'name': 'MAXJUMPS', 'check': 'Number'},
    {'type': 'field_checkbox', 'name': 'WALLS', 'checked': false},
  ],
  'inputsInline': true,
  'previousStatement': null,
  'nextStatement': null,
  'style': 'general_blocks',
  'tooltip': 'Jumps the player when standing, platformer style. Put it in an "if" with a button.',
});

// True while a player moved by the Jump block is jumping (going up), falling, standing on the ground, or moving (its x or y changed in the last frame); and
// for one frame when it has landed (came down onto the ground).
const buildPlatformerStateBlock = () => ({
  'type': 'sprite_platformer_state',
  'message0': `${PLAYER_ICON} %1 is %2`,
  'args0': [
    {'type': 'field_pool_dropdown', 'name': 'PLAYER', 'options': jumpSpriteOptions},
    {'type': 'field_dropdown', 'name': 'STATE', 'options': [
      ['jumping', 'jumping'], ['falling', 'falling'], ['on the ground', 'ground'], ['landed', 'landed'], ['moving', 'moving'],
    ]},
  ],
  'output': 'Boolean',
  'style': 'general_blocks',
  'tooltip': 'True while the platform player is jumping, falling, standing, landed or moving.',
});

// The number of jumps a player moved by the Jump block has made since it last stood on the ground (a number for the comparison blocks).
const buildPlatformerJumpsBlock = () => ({
  'type': 'sprite_platformer_jumps',
  'message0': `${PLAYER_ICON} %1 jumps made`,
  'args0': [
    {'type': 'field_pool_dropdown', 'name': 'PLAYER', 'options': jumpSpriteOptions},
  ],
  'output': 'Number',
  'style': 'general_blocks',
  'tooltip': 'Jumps made since the player last stood on the ground.',
});

Blockly.defineBlocksWithJsonArray([
  buildCollisionCheckBlock(),
  buildPlatformerBlock(),
  buildPlatformerStateBlock(),
  buildPlatformerJumpsBlock(),
]);

// A predictive (check-BEFORE-moving) software playfield collision block
// (collision_check_playfield_move), adapted from Random Terrain's
// "Sprite With Collision Prevention" example (AtariAge), was tried here and
// removed again - real testing found it reported collisions against pixels
// the player wasn't actually near, even after fixing two earlier bugs found
// along the way (a row-height formula that didn't scale with this project's
// Superchip pfres, and a compound "&&"-plus-nested-"if" condition never
// actually proven to compile correctly). Root cause not isolated before the
// approach was abandoned in favor of adapting this app's already-working
// built-in "background collision" example blocks (hardware collision_get,
// checked one-frame-delayed - see collision_check_position above) instead of
// continuing to chase custom pfread() box math. See git history on this file
// and on generators/bbasic/collision.js for the full account.

// "Sprite overlap starts / stops": true for the one frame in which two sprites begin to overlap, or stop overlapping (see
// generators/bbasic/sprite-overlap.js).
// (The pool sprite, and all / any of the pool sprites, are offered like in the Collided block: see blocks/sprite-pool.js.)
const overlapOptions = () => collisionOptions().filter((option) => option[1] !== 'playfield');
Blockly.defineBlocksWithJsonArray([
  {
    'type': 'sprite_overlap_event',
    'message0': 'Sprite %1 and %2 overlap %3',
    'args0': [
      {'type': 'field_pool_dropdown', 'name': 'VAR0', 'options': overlapOptions},
      {'type': 'field_pool_dropdown', 'name': 'VAR1', 'options': () => overlapOptions().slice(1).concat(overlapOptions().slice(0, 1))},
      {'type': 'field_dropdown', 'name': 'MODE', 'options': [['starts', 'starts'], ['stops', 'stops']]},
    ],
    'output': 'Boolean',
    'style': 'general_blocks',
    'tooltip': 'True for one frame when two sprites start or stop overlapping.',
  },
]);
