'use strict';

// The 7800basic generator: the blocks of an Atari 7800 project (Options tab: Console) as a 7800basic program, which hooks/rom-7800.js
// builds. It is a separate generator beside the batari Basic one (generators/bbasic.js): 7800basic grew out of batari Basic and
// reads much the same, but the bB generator's block code leans on its kernels' variables, banks and flag pools all through, so the
// blocks a 7800 project can use have their code here (generators/b7800/blocks.js).
//
// The program has the same shape as a 2600 one (generators/bbasic.bb.hbs): the events in the same order (System start; then, from
// fullgameloop, Title screen start, the Title screen update loop when it has blocks, Gameplay start, the main loop with Gameplay
// update and the blocks outside any event, then Gameover start and Gameover update, back to fullgameloop), Change state jumping to a
// start event, and commongamelogic, the work every frame does before the frame is drawn (the frame counter, Run once, the switch and
// Fire button edges, the keypads). The variables: the project's and the generator's (named from an underscore) take a to z, then
// var0 to var99, then the 1.5K of RAM from $2200 (by dim, in finish()); lists take a run of bytes there.
//
// Lines are made without their indent: a line starting with "@" is a label (it goes to column 0, without the @), "end" closes an asm
// block or a data table at column 0, and every other line gets a space in front (normalize).
import Blockly from 'blockly/core';
import {useConfigurationStorage} from '../hooks/project';
import {saveGameIdOf, savedVariablesOf, usesSaveGame} from '../utils/saved-variables';
import {CART_RAM_END_7800, CART_RAM_START_7800, hasCartRam7800, lastBank7800, lastBankBlocks7800, options7800Of} from '../hooks/rom-7800';
import {romAt4k7800} from '../utils/code-banks-7800';
import {RESERVED_NAMES_7800} from './b7800/reserved-names';
import {SCREEN_COLOR_EMPTY_PROJECT_7800, palettes7800Of, screenColor7800Of} from '../utils/sprite-7800';
import installBlocks, {KEYPAD_KEYS} from './b7800/blocks';
import installSprites from './b7800/sprites';
import installSpriteLoop from './b7800/sprite-loop';
import installMotion from './b7800/motion';
import installBackground from './b7800/background';
import installSolid from './b7800/solid';
import installPathfind from './b7800/pathfind';
import installScore from './b7800/score';
import installScoreTimer from './b7800/score-timer';
import installText, {TEXT_X_TYPES_7800} from './b7800/text';
import installSound from './b7800/sound';
import installSpeech from './b7800/speech';
import installTriggers from './b7800/triggers';
import installSpriteEffects from './b7800/sprite-effects';
import installPfDraw, {PF_DRAW_TYPES_7800} from './b7800/pf-draw';
import installTitle from './b7800/titlescreen';
import installBands from './b7800/bands';
import installPictures from './b7800/pictures';

const B7800 = new Blockly.CodeGenerator('B7800');
B7800.addReservedWords(RESERVED_NAMES_7800.join(','));

// The order of operations. 7800basic works out * / // first, then + -, then & | ^ (one level, left to right), so the three bitwise
// operators have one order here: one inside another always gets parentheses.
Object.assign(B7800, {
  ORDER_ATOMIC: 0,
  ORDER_MEMBER: 1.2,
  ORDER_FUNCTION_CALL: 2,
  ORDER_UNARY_NEGATION: 4.3,
  ORDER_LOGICAL_NOT: 4.4,
  ORDER_MULTIPLICATION: 5.1,
  ORDER_DIVISION: 5.2,
  ORDER_MODULUS: 5.3,
  ORDER_SUBTRACTION: 6.1,
  ORDER_ADDITION: 6.2,
  ORDER_RELATIONAL: 8,
  ORDER_EQUALITY: 9,
  ORDER_BITWISE: 10,
  ORDER_LOGICAL_AND: 13,
  ORDER_LOGICAL_OR: 14,
  ORDER_CONDITIONAL: 15,
  ORDER_ASSIGNMENT: 16,
  ORDER_NONE: 99,
});

// The bytes the variables go in, in order: a to z, var0 to var99 (7800basic gives a game these 126), then the RAM from $2200 to $27FF,
// then, with a ROM size that has RAM on the cartridge, $4000 to $7FFF.
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
// The graphics lines in their blocks (a newblock line starts the next one), the blocks without a graphic left out (a newblock at the
// start of a bank would leave one empty: a whole block of the bank lost).
const graphicBlocks = (lines) => {
  const blocks = [[]];
  lines.join('\n').split('\n').forEach((line) => (line.trim() === 'newblock' ? blocks.push([]) : blocks[blocks.length - 1].push(line)));
  return blocks.filter((block) => block.some((line) => /\bincgraphic\b/.test(line)));
};
const VAR_SLOTS = Array.from({length: 100}, (_, i) => `var${i}`);
const EXTRA_RAM_START = 0x2200;
const EXTRA_RAM_END = 0x27FF;
const hex4 = (n) => '$' + n.toString(16).toUpperCase().padStart(4, '0');

// The events, as the event block's dropdown names them.
export const EVENT_NAMES_7800 = ['system_start', 'title_start', 'title_update', 'gameplay_start', 'gameplay_update', 'gameover_start',
  'gameover_update'];

// The block an error is about goes with the error, for its warning icon on the Blocks tab (see hooks/block-warnings.js): the innermost,
// a block inside another tags it first.
B7800.blockToCode = function(block, opt) {
  try {
    return Object.getPrototypeOf(this).blockToCode.call(this, block, opt);
  } catch (error) {
    if (block && block.id && error && typeof error === 'object' && !error.blockId) error.blockId = block.id;
    throw error;
  }
};

B7800.init = function(workspace) {
  Object.getPrototypeOf(this).init.call(this, workspace);
  // A disabled block, and the blocks inside one, make no code, and the scans below do not see them.
  this.workspace = workspace;
  this.enabledBlocks = workspace.getAllBlocks(false).filter((block) => block.isEnabled() && !block.getInheritedDisabled());
  // A project with no blocks yet plays the 2600's starting game (see emptyProjectStart).
  this.emptyProject = !this.enabledBlocks.length;
  // Blocks the 7800 does not have yet (those of a project made for the 2600, say): all named at once, by their text on the workspace.
  const missing = new Map();
  this.enabledBlocks.forEach((block) => {
    if (!supports7800(block.type) && !missing.has(block.type)) missing.set(block.type, block.toString(40));
  });
  if (missing.size) {
    throw new Error(`these blocks are not on the Atari 7800 yet (disable or remove them): ${[...missing.values()].map((text) => `"${text}"`).join(', ')}`);
  }
  if (!this.nameDB_) this.nameDB_ = new Blockly.Names(this.RESERVED_WORDS_);
  else this.nameDB_.reset();
  this.nameDB_.setVariableMap(workspace.getVariableMap());
  this.nameDB_.populateVariables(workspace);
  this.nameDB_.populateProcedures(workspace);
  this.config = (useConfigurationStorage() && useConfigurationStorage().value) || {};
  // (codeBanks, from the build when bank 1 ran out of room: see utils/code-banks-7800.js and finish.)
  this.options = {...options7800Of(this.config), ...(this.extraOptions || {})};
  // Program code in the other banks (asked 2026-12-28): a bankswitched size without banksets. Where bank 1 is not always there (all but
  // 144k, 272k and 528k), the tables read while any bank is in go with the chip tables, copied to the same place in every code bank.
  this.codeBanks = !!(this.options.codeBanks && lastBank7800(this.options.romSize) && !this.options.bankset);
  this.codeBanksShared = this.codeBanks && !romAt4k7800(this.options.romSize);
  // The Options tab's Even out left and right speed (a 160 mode only): the sprites' moves across by 141/256, kept in 256ths of a pixel in
  // _fx (b7800/sprites.js, b7800/motion.js); halfXUsed once a block keeps them.
  this.evenX = this.config.evenSpeed7800 === true && String(this.config.displayMode7800 || '160A').startsWith('160');
  this.halfXUsed = false;
  // The draw order of the sprites (asked 2026-12-23, b7800/sprites.js): the Options tab's Draw sprites by height on the screen, and whether
  // the blocks set layers or move a sprite to the front or the back of its layer.
  this.drawByY = this.config.drawByY7800 === true;
  this.drawLayersUsed = false;
  this.drawOrderUsed = false;
  // The Save game and Load game blocks: the variables they keep (the Options tab's Saved variables), see game_save in b7800/blocks.js.
  this.saveGameUsed = usesSaveGame(this.enabledBlocks);
  this.savedVariables = this.saveGameUsed ? savedVariablesOf(this.config, workspace) : [];
  // The screen's background color at the start (register BACKGRND, as text $XX): the one set on the Playfield tab (screenColor7800), else
  // the starting game's green with no blocks and black with them.
  const screenColor = screenColor7800Of(this.config);
  this.startScreenColor = `$${(screenColor === null ? (this.emptyProject ? SCREEN_COLOR_EMPTY_PROJECT_7800 : 0) : screenColor).toString(16).toUpperCase().padStart(2, '0')}`;
  this.gameEvents = {};
  EVENT_NAMES_7800.forEach((name) => {
    this.gameEvents[name] = [];
  });
  this.subroutines = new Map();
  this.functions = new Map();
  this.dataTablesUsed = new Map();
  this.labelNumber = 0;
  this.pendingPreambleLines = [];
  this.preambleSlot = 0;
  this.preambleSlotsUsed = 0;
  // The generator's variables, in the order they are asked for: {name, bytes}; and the bits it packs into shared bytes.
  this.devVars = new Map();
  this.flagFamilies = new Map();
  this.commonLines = [];
  this.runOnceCount = 0;
  // Whether a Shake screen block is used (see commonGameLogic).
  this.shakeUsed = false;
  // The Draw screen blocks' frames: true in the game, false on the title screen (see draw_screen in b7800/blocks.js).
  this.drawFrames = new Set();
  this.runOnceTotal = this.enabledBlocks.filter((block) => block.type === 'event_run_once').length;
  this.everyCounters = new Map();
  this.switchEdges = new Set();
  this.firePatterns = new Map();
  this.doubleTaps = [];
  this.direction8 = new Set();
  this.keypadIds = new Set();
  this.keypadsUsed = new Set();
  // The ports the controller blocks read (b7800/blocks.js input_controller_get): port -> {kinds, reads}.
  this.controllersUsed = new Map();
  // What the build has plugged into the ports, {port: kind}, for the emulator (public/index.html's setControllers7800).
  this.controllerKinds = {};
  this.lists = new Map();
  // The bytes at the start of the cartridge's RAM ($4000) a part of the program dimmed itself (the map kept in RAM: b7800/background.js);
  // the variables that go to the cartridge's RAM come after them (see variableDims).
  this.cartRamReserved = 0;
  // Banksets (see chipTables): the tables the graphics chip reads, gathered at the start of the program.
  this.chipTableLines = [];
  // The last byte of the cartridge's RAM the variables can have: below the packed tile sets' place at its top (b7800/background.js
  // charPacking), else its end.
  this.cartRamEnd = CART_RAM_END_7800;
  this.charPackingMade = undefined;
  this.repeatDepth = 0;
  this.repeatDepthMax = 0;
  // The sprites the blocks name (Player 0 and up), the animation tables they read, and the graphics (see b7800/sprites.js).
  this.spritesUsed = new Set();
  this.namedSpritesMade = null;
  this.objectsUsed = new Set();
  this.objectSlots = null;
  this.slotCounts = null;
  this.spriteTablesUsed = new Set();
  this.spriteGraphicsMade = null;
  this.graphicFiles = {};
  this.graphicPacks = [];
  // The ROM bytes of each item of the project this build put in (the tabs show them beside the IDs, see utils/graphic-bytes.js):
  // {kind: {id: bytes}}, kind sprites, backgrounds, data, sounds, songs, text, title (by "page:card") or pictures (the Pictures tab's);
  // titleGraphics the title's pictures. (titleCode: the labels each title card's code is between, [{ref, start, end}], which the build
  // measures.)
  this.romBytes = {sprites: {}, backgrounds: {}, data: {}, sounds: {}, songs: {}, text: {}, title: {}, pictures: {}, titleGraphics: 0, titleCode: []};
  // The pictures the Picture blocks show (ids), and the Pictures tab's pictures, read once (see b7800/pictures.js).
  this.picturesUsed = new Set();
  this.pictureList = null;
  // The box test of the collision blocks, and the pairs of sprites the overlap blocks watch (see b7800/sprites.js).
  this.hitUsed = false;
  this.boxTablesUsed = false;
  // The sprites the behavior blocks move, and what they use (see b7800/motion.js).
  this.motion = {velocity: new Map(), gravity: new Map(), fire: new Map(), seek: new Map(), lock: new Map(), accel: new Map(),
    decel: new Map(), edges: new Set(), modes: new Set(), axes: new Set(), turns: new Set(), fireVelocity: false, decelUsed: false,
    pfcheck: new Set(), land: new Map(), back: false};
  // The blocks that test the solid tiles: Undo last move's sprites, the Platform block's (see b7800/solid.js).
  this.solidUsed = false;
  this.solidDirectionTable = false;
  // The path blocks' objects, each its index in the paths' tables (see b7800/pathfind.js).
  this.pathUsed = false;
  this.pathObjects = new Map();
  this.undo = new Map();
  this.platform = new Map();
  this.overlapPairs = new Map();
  // The background parts the blocks use (see b7800/background.js).
  this.bg = {};
  this.bgDataMade = null;
  this.variableUsage = null;
  this.bandConfigsMade = null;
  // The characters' graphic (the tiles and the score's digits), and what the score blocks use (see b7800/score.js).
  this.charGraphicsMade = undefined;
  this.scoreDataMade = null;
  this.scoreBcdUsed = false;
  this.scoreColorUsed = false;
  this.scoreFontSwitched = false;
  // (The score bars and their color, and the two score layouts in the program: see b7800/score.js.)
  this.scoreBarsUsed = false;
  this.scoreBarColorUsed = false;
  this.scoreLayoutScan();
  this.scoreTimerScan(this.config);
  // (The score's color fade and flashes, d the digits and b the bars; whether a flash of the bars is in the program, which gives them a
  // separate color, and a background color block, which gives the score its background row: known first, for the graphic.)
  this.scoreFade = false;
  this.scoreFlashes = new Set();
  this.scoreFlashBars = this.enabledBlocks.some((block) => block.type === 'score_flash' && block.getFieldValue('TARGET') !== 'digits');
  this.scoreBkUsed = this.enabledBlocks.some((block) => block.type === 'score_bk_color_set');
  this.scoreBkRowMade = undefined;
  // The sprite effects the blocks use (see b7800/sprite-effects.js); whether a sprite follows the playfield's scrolling is known first,
  // for the Playfield scroll blocks.
  this.spritePlayback = false;
  this.spriteSize = false;
  this.spriteNoise = false;
  this.spriteFades = new Set();
  this.spriteRainbows = new Set();
  this.rainbowRanges = [];
  this.spriteFollow = this.enabledBlocks.some((block) => block.type === 'sprite_scroll_with_playfield_set');
  // The playfield's color fades ('bk', 'pf') and rainbow (see b7800/sprite-effects.js); its Draw blocks' kinds of work, and whether a
  // block gives the drawing engine work or brings a background in with a transition (see b7800/pf-draw.js). Whether a color block or
  // the drawing engine works each frame is known first, for the frames of blocks made before them (see frameLines).
  this.pfFades = new Set();
  this.pfRainbow = false;
  this.pfKinds = new Set();
  const used = (types) => this.enabledBlocks.some((block) => types.includes(block.type));
  this.colorFxUsed = used(['sprite_player_fade_to', 'sprite_player_rainbow_colors', 'background_fade_to', 'background_rainbow_colors']);
  // (The palettes' colors kept in RAM, _palcol: with the color effects, and with Set palette color and Palette color, see b7800/blocks.js.)
  this.paletteRamUsed = this.colorFxUsed || used(['palette_7800_set', 'palette_7800_get']);
  this.pfDrawUsed = used(PF_DRAW_TYPES_7800);
  this.pfTransition = used(['background_transition']);
  // What the text blocks use (see b7800/text.js): the messages Show text names (ids as strings), whether one picks a message by number.
  this.textUsed = false;
  this.textById = false;
  this.textShown = new Set();
  this.textColorUsed = false;
  this.textDataMade = null;
  this.textPairs = false;
  // (The text area, the scrolling, the line scroll, Clear text after, Blink text and Fade text to; the scrolling messages by id, all of
  // them by number; the text typed in blocks.)
  this.textArea = false;
  this.textScroll = false;
  this.textLineScroll = false;
  this.textClearAfter = false;
  this.textBlink = false;
  this.textFade = false;
  this.textScrollIds = new Set();
  this.textScrollById = false;
  this.textLiterals = new Map();
  // (Whether a block sets the text's background color, which gives the text its background row: known first, for the graphic.)
  this.textBkUsed = this.enabledBlocks.some((block) => block.type === 'text_minikernel_set_background');
  this.textBkRowMade = undefined;
  // (Text anywhere on the screen and the text box, asked 2026-12-20: whether a Show text block gives a line its x, and whether a text
  // box block is used, known first: a row then keeps its x (and with the box its width); the box's messages by id, every one by
  // number, and the frames it draws, by id, with their place.)
  this.textXUsed = this.enabledBlocks.some((block) => TEXT_X_TYPES_7800.includes(block.type) && !!block.getInputTargetBlock('X'));
  this.textBox = this.enabledBlocks.some((block) => /^text_7800_box_/.test(block.type));
  this.textBoxIds = new Set();
  this.textBoxById = false;
  this.textFramesUsed = new Map();
  this.textFrameData = null;
  this.textFrameList = null;
  // The triggers of the scenes (see b7800/triggers.js): the checks and the scenes, and whether a check is made.
  this.triggerUsed = false;
  this.triggerScan();
  // What plays sound (see b7800/sound.js).
  this.soundScan();
  // What the AtariVox says and keeps (see b7800/speech.js; after the sound, as it reads the music).
  this.speechScan();
  this.warnings = [];
  // The title screen's pages and what its blocks use (see b7800/titlescreen.js).
  this.titleGraphicsMade = undefined;
  this.titleFadeUsed = false;
  this.titleScan();
};

// Counts ROM bytes to an item of the project (see romBytes).
B7800.addRomBytes = function(kind, id, bytes) {
  const list = this.romBytes[kind];
  list[id] = (list[id] || 0) + bytes;
};

// The bytes of assembly lines' .byte rows (a row's values are split by commas).
B7800.byteRowBytes = (lines) => lines.reduce((total, line) => {
  const match = /^\s*\.byte\s+(.*)$/.exec(String(line));
  return total + (match ? match[1].split(',').length : 0);
}, 0);

// The tables the graphics chip reads from ROM, not only the program (the maps, the text's lines and its fill and cursor characters, the
// text box frames, the score's fill), as assembly lines: with banksets (the ROM Options checkbox) the graphics chip reads the other half
// of the ROM, so these are gathered at the start of the program (low in the ROM, away from the graphics at its top) between _chipstart
// and _chipend, and the build copies them to the same place in the graphics half (hooks/7800-compiler.js); returns no lines then.
// Without banksets they stay where they are (the lines given back).
B7800.chipTables = function(lines) {
  if (!this.options.bankset) return this.everyBankTables(lines);
  this.chipTableLines.push(...lines);
  return [];
};
// Tables read while any bank may be in (the chip tables, and the AtariVox's phrases, which 7800basic sends between frames): with code
// in the other banks (codeBanksShared) they are gathered with the chip tables, which each code bank has a copy of at the same place
// (utils/code-banks-7800.js); else the lines given back.
B7800.everyBankTables = function(lines) {
  if (!this.codeBanksShared) return lines;
  this.chipTableLines.push(...lines);
  return [];
};

// A new label for a block's code, unique in the program.
B7800.newLabel = function(kind) {
  this.labelNumber += 1;
  return `_${kind}_${this.labelNumber}`;
};

// Assembly lines (inside asm ... end, labels as "@name") with each branch that may not reach its label (a label in the lines) made a
// branch the other way over a jmp. A line is taken at its most bytes (an address as 2 bytes, as it is when the variable is not in the
// zero page), so a branch left alone reaches.
const BRANCHES = {bcc: 'bcs', bcs: 'bcc', beq: 'bne', bne: 'beq', bmi: 'bpl', bpl: 'bmi', bvc: 'bvs', bvs: 'bvc'};
const asmBytesAtMost = (line) => {
  const [op, ...rest] = line.trim().split(/\s+/);
  if (!op || op.startsWith('@') || op.startsWith(';')) return 0;
  if (op === '.byte') return rest.join('').split(',').length;
  if (BRANCHES[op]) return 2;
  const operand = rest.join('');
  if (!operand || /^a$/i.test(operand)) return 1;
  return /^[#(]/.test(operand) ? 2 : 3;
};
B7800.longBranches = function(lines) {
  let out = lines;
  for (;;) {
    const places = [];
    const labels = new Map();
    out.reduce((pc, line, i) => {
      places[i] = pc;
      if (line.trim().startsWith('@')) labels.set(line.trim().slice(1).trim(), pc);
      return pc + asmBytesAtMost(line);
    }, 0);
    let changed = false;
    out = out.flatMap((line, i) => {
      const [op, target, more] = line.trim().split(/\s+/);
      if (!BRANCHES[op] || more !== undefined || !labels.has(target)) return [line];
      const distance = labels.get(target) - (places[i] + 2);
      if (distance <= 127 && distance >= -128) return [line];
      changed = true;
      const over = this.newLabel('far');
      return [`${BRANCHES[op]} ${over}`, `jmp ${target}`, `@${over}`];
    });
    if (!changed) return out;
  }
};

// A variable the generator uses (a byte, or `bytes` side by side), named from an underscore; the name it got (a project variable
// with the same name keeps it, this one gets a number after it). A name given first as a byte and later with more keeps the most.
B7800.devVar = function(name, bytes = 1) {
  const real = this.nameDB_.getName(name, Blockly.Names.DEVELOPER_VARIABLE_TYPE);
  const known = this.devVars.get(real);
  if (!known) this.devVars.set(real, {name: real, bytes});
  else if (bytes > known.bytes) known.bytes = bytes;
  return real;
};

// A bit the generator uses: the bits of a family share bytes, eight to a byte (the frame-to-frame flags of the input checks and the
// double taps). Returns "byte{bit}".
B7800.flagBit = function(family, key) {
  if (!this.flagFamilies.has(family)) this.flagFamilies.set(family, new Map());
  const bits = this.flagFamilies.get(family);
  if (!bits.has(key)) bits.set(key, bits.size);
  const index = bits.get(key);
  return `${this.devVar(`_${family}${Math.floor(index / 8)}`)}{${index % 8}}`;
};

// A project variable's name, by its id.
B7800.variableName = function(id) {
  return this.nameDB_.getName(id, Blockly.Names.NameType.VARIABLE);
};

// The byte a value worked out ahead of its statement is left in (random from-to, a function's result, a table read by a worked out
// id): one a value of the statement, shared by the statements (they use it up before the next one starts).
B7800.preambleResult = function() {
  const slot = this.preambleSlot++;
  this.preambleSlotsUsed = Math.max(this.preambleSlotsUsed, this.preambleSlot);
  return this.devVar(`_pv${slot}`);
};

// The lines that run one frame of the game: the display lists cleared, the work of every frame, the sprites plotted (with the sound,
// _framedraw), the frame drawn. In the game (not the title screen) the score is plotted when it is shown; the text rows in both.
// Double buffered (the Options tab's Double buffering, asked 2026-12-21: 7800basic's doublebuffer): the frame is drawn into the display
// lists not shown and _dbframe flips them (doublebuffer flip, at the end of the screen); double buffering is turned on first when it is
// off (the title screen's pages turn it off, see b7800/titlescreen.js, as their banks and Player card work on the lists shown).
B7800.frameLines = function(game = false) {
  const on = this.options.doubleBuffer ? this.newLabel('dbon') : null;
  const drawn = on ? ['asm', 'lda doublebufferstate', `bne .${on}`, 'end', 'doublebuffer on', `@${on}`] : [];
  // (With a background, the frame starts from the background drawn last frame: see b7800/background.js.)
  // (The sprite color blocks' work first, before the screen is drawn: see b7800/sprite-effects.js.)
  // (And first the transition's steps and the drawing engine's, before the background is drawn: see b7800/pf-draw.js.)
  // (First the game's colors back after the title's: see b7800/titlescreen.js.)
  return [...this.titleRestoreLine(), ...drawn, ...(this.pfTransition ? ['gosub _bgtrframe'] : []), ...(this.colorFxUsed || this.spriteFades.size || this.spriteRainbows.size ? ['gosub _sprcolors'] : []),
    ...(this.pfDrawUsed ? ['gosub _pfdframe'] : []), this.bg.used ? 'gosub _bgframe' : 'clearscreen',
    // (The frame's logic before the score's plotting, the first to wait for the screen to end: the time the screen is not shown, about 8000
    // cycles at 192 lines, is left to the plotting. Asked 2026-12-29.)
    'gosub commongamelogic', ...(game && this.scoreData().shown ? ['gosub _scoreplot'] : []),
    ...(this.textUsed ? ['gosub _txtplot'] : []), ...(this.picturesUsed.size ? ['gosub _picplot'] : []), 'gosub _framedraw',
    // (Path finding's steps while the frame waits for the screen: see b7800/pathfind.js.)
    ...(game && this.pathUsed ? ['asm', 'jsr _pfidle', 'end'] : []),
    // (Double buffered, the score's digits are written after the flip: see b7800/score.js.)
    ...(this.options.doubleBuffer ? ['gosub _dbframe', ...(game && this.scoreData().shown ? ['gosub _scorewrite'] : [])] : ['drawscreen'])];
};
// The flip of the double buffered frame (see frameLines): 7800basic's flip has no pause, so the Pause button's routine (as drawscreen
// runs it), and the smooth scroll's copy of the DLL shown (b7800/background.js _bgfyapply).
B7800.doubleBufferRoutine = function() {
  if (!this.options.doubleBuffer) return [];
  return ['@_dbframe', 'doublebuffer flip', ...(this.options.pausesGame || this.fineScrollUsed() ? ['asm',
    ...(this.options.pausesGame ? ['jsr pauseroutine'] : []), ...(this.fineScrollUsed() ? ['jsr _bgfyapply'] : []), 'end'] : []), 'return'];
};

B7800.addGameEvent = function(eventName, code) {
  (this.gameEvents[eventName] || (this.gameEvents[eventName] = [])).push(code);
};

// A statement's code: the lines worked out ahead of its values first (see preambleResult; a value gives them as lines in front of the
// value, joined by new lines, which scrub_ takes off the value and keeps here until its statement is done), then the comment of the block.
B7800.scrub_ = function(block, code, thisOnly) {
  if (block.outputConnection && typeof code === 'string' && code.includes('\n')) {
    const lines = code.split('\n');
    this.pendingPreambleLines.push(...lines.slice(0, -1));
    code = lines[lines.length - 1];
  }
  let commentCode = '';
  if (!block.outputConnection || !block.outputConnection.targetConnection) {
    const comment = block.getCommentText();
    if (comment) commentCode += comment.split('\n').map((line) => `rem ${line}`).join('\n') + '\n';
  }
  let preambleCode = '';
  if (!block.outputConnection) {
    if (this.pendingPreambleLines.length) preambleCode = this.pendingPreambleLines.map((line) => line + '\n').join('');
    this.pendingPreambleLines = [];
    this.preambleSlot = 0;
  }
  const nextBlock = block.nextConnection && block.nextConnection.targetBlock();
  const nextCode = thisOnly ? '' : this.blockToCode(nextBlock);
  return commentCode + preambleCode + code + nextCode;
};

// A value block alone on the workspace makes nothing.
B7800.scrubNakedValue = function() {
  return '';
};

// Takes the lines worked out ahead of the values read so far (a condition's, before the line that tests it).
B7800.takePreamble = function() {
  const lines = this.pendingPreambleLines;
  this.pendingPreambleLines = [];
  return lines;
};

// One line a statement, the labels at column 0.
const normalize = (code) => {
  let inAsm = false;
  return code.split('\n').map((raw) => {
    const line = raw.trim();
    if (!line) return '';
    if (line.startsWith('@')) return line.replace(/^@\s*/, '');
    if (line === 'end') {
      inAsm = false;
      return 'end';
    }
    if (line === 'asm') inAsm = true;
    return (inAsm ? '  ' : ' ') + line;
  }).filter((line, i, lines) => line !== '' || (i > 0 && lines[i - 1] !== '')).join('\n');
};
B7800.normalize = normalize;

// The work every frame does before the frame is drawn (see the template in finish()).
B7800.commonGameLogic = function() {
  const lines = [`${this.devVar('_frame')} = ${this.devVar('_frame')} + 1`];
  // Run once (see event_run_once in blocks.js): each block has a touched bit (low half of its byte) and a fired bit (high half);
  // every frame the fired bits of the blocks that were not reached last frame are cleared, and the touched bits too.
  for (let byte = 0; byte < Math.ceil(this.runOnceCount / 4); byte++) {
    const name = this.devVar(`_runonce${byte}`);
    lines.push('asm', `lda ${name}`, 'lsr', 'lsr', 'lsr', 'lsr', `and ${name}`, 'asl', 'asl', 'asl', 'asl', `sta ${name}`, 'end');
  }
  // The console switches "was just switched on": the state of each one last frame in a bit, the edge in another.
  this.switchEdges.forEach((name) => {
    const last = this.flagBit('edge', `${name}_last`);
    const just = this.flagBit('edge', `${name}_just`);
    const skip = this.newLabel('edge');
    lines.push(`${just} = 0`, `if !${name} then ${last} = 0 : goto ${skip}`, `if !${last} then ${just} = 1`, `${last} = 1`, `@${skip}`);
  });
  // The Fire button's patterns, a joystick's button at a time (test: joy0fire, or joy0fire0 for Fire 2): the frames it has been held (up
  // to 255), and released this frame.
  this.firePatterns.forEach((test, joy) => {
    const held = this.devVar(`_${joy}held`);
    const released = this.flagBit('fire', `${joy}_released`);
    const down = this.newLabel('fire');
    const done = this.newLabel('fire');
    lines.push(`${released} = 0`, `if ${test} then goto ${down}`, `if ${held} then ${released} = 1`, `${held} = 0`, `goto ${done}`,
        `@${down}`, `if ${held} < 255 then ${held} = ${held} + 1`, `@${done}`);
  });
  // Double-tapped: each block's window counts down from its frames after a release; a release while it is open is the double tap.
  this.doubleTaps.forEach(({joy, frames, index}) => {
    const windowVar = this.devVar(`_dtap${index}`);
    const result = this.flagBit('fire', `dtap${index}`);
    const released = this.flagBit('fire', `${joy}_released`);
    const skip = this.newLabel('dtap');
    lines.push(`${result} = 0`, `if ${windowVar} then ${windowVar} = ${windowVar} - 1`, `if !${released} then goto ${skip}`,
        `if ${windowVar} then ${result} = 1 : ${windowVar} = 0 : goto ${skip}`, `${windowVar} = ${frames}`, `@${skip}`);
  });
  // The 8-way direction of a joystick, from its nibble of SWCHA (0 for pressed) through a table (see input_joystick_direction8).
  this.direction8.forEach((joy) => {
    lines.push('asm', 'lda SWCHA', ...(joy === 'joy0' ? ['lsr', 'lsr', 'lsr', 'lsr'] : ['and #$0F']), 'eor #$0F', 'tax',
        'lda _joydir8table,x', `sta ${this.devVar(`_${joy}dir8`)}`, 'end');
  });
  // The key held on a keypad, 1 to 12 (* is 10, 0 is 11, # is 12), 0 for none.
  this.keypadIds.forEach((port) => {
    const id = this.devVar(`_keypad${port}`);
    const done = this.newLabel('keypad');
    lines.push(`${id} = 0`, ...KEYPAD_KEYS.map((key, i) => `if keypad${port}key${key} then ${id} = ${i + 1} : goto ${done}`), `@${done}`);
  });
  // The score's timer (see b7800/score-timer.js).
  lines.push(...this.scoreTimerLines());
  // The title screen's animations and fades (see b7800/titlescreen.js).
  lines.push(...this.titleCommonLines());
  return lines.join('\n');
};

// Shake screen: while frames are left, the picture moves a few lines (7800basic's shakescreen lo, a random 0 to a quarter of a zone)
// on the frames the count left is odd, and is put back on the others and at the end.
// (With the plotting: it changes where the zones are.)
B7800.shakeLines = function() {
  if (!this.shakeUsed) return [];
  const shake = this.devVar('_shake');
  const off = this.newLabel('shake');
  const done = this.newLabel('shake');
  return [`if ${shake} = 0 then goto ${done}`, `${shake} = ${shake} - 1`, `if !${shake}{0} then goto ${off}`, 'shakescreen lo',
    `goto ${done}`, `@${off}`, 'shakescreen off', `@${done}`];
};

// The game event's code, between its begin and end labels.
B7800.eventCode = function(eventName) {
  return (this.gameEvents[eventName] || []).filter((code) => code.trim()).join('\n');
};

// The generator's RAM the graphics chip reads (by the start of the name): the map shown in RAM, the display list list of fine scrolling, the
// score's characters and its bars'.
const CHIP_RAM_7800 = ['_bgram', '_bgdll', '_scorechars', '_scorebarchars'];

// The dim lines: every variable a byte (or its run of bytes), a to z first, then var0 to var99, then the RAM from $2200, then (a ROM
// size with RAM on the cartridge) the cartridge's RAM from $4000: what fits in the console's RAM stays there, as without it. Throws when
// they do not fit.
B7800.variableDims = function(userNames) {
  const singles = [];
  const runs = [];
  [...userNames.map((name) => ({name, bytes: 1})), ...this.devVars.values(), ...[...this.lists.values()].map((list) => ({name: list.name, bytes: list.count}))]
      .forEach((entry) => (entry.bytes > 1 ? runs : singles).push(entry));
  const dims = [];
  const slots = [...LETTERS, ...VAR_SLOTS];
  let extra = EXTRA_RAM_START;
  const cartRam = hasCartRam7800(this.options && this.options.romSize);
  let cart = CART_RAM_START_7800 + (cartRam ? this.cartRamReserved : 0);
  // (Where each variable went, for the variable lists of the ROM space panel: see variableUsage below.)
  const users = new Set(userNames);
  // (The project's lists by the name the program gives them, which the debug info lists a byte at a time under the project's name: see
  // collectDebugVariables7800 in hooks/debug-symbols.js.)
  const listNames = new Map([...this.lists.entries()].map(([listName, list]) => [list.name, listName]));
  const placed = {letter: [], varSlot: [], extraRam: [], cartRam: []};
  const place = (list, slot, name, bytes = 1) => {
    dims.push(`dim ${name} = ${slot}`);
    placed[list].push({slot, name: bytes > 1 ? `${name} (${bytes} bytes)` : name, isUserVariable: users.has(name),
      ...(listNames.has(name) ? {isList: true, listName: listNames.get(name)} : {})});
  };
  // (A byte or a run in the console's RAM from $2200 while it fits, else in the cartridge's when it has some; past both, counted on
  // in the console's, for the error below.)
  // (With banksets the graphics chip reads the other half of the cartridge's RAM, so the bytes it reads stay in the console's.)
  const chipReads = (name) => this.options.bankset && CHIP_RAM_7800.some((prefix) => name.startsWith(prefix));
  const placeRun = (name, bytes) => {
    if (cartRam && !chipReads(name) && extra + bytes - 1 > EXTRA_RAM_END && cart + bytes - 1 <= this.cartRamEnd) {
      place('cartRam', hex4(cart), name, bytes);
      cart += bytes;
      return;
    }
    place('extraRam', hex4(extra), name, bytes);
    extra += bytes;
  };
  singles.forEach(({name}) => {
    if (slots.length) {
      const slot = slots.shift();
      place(LETTERS.includes(slot) ? 'letter' : 'varSlot', slot, name);
      return;
    }
    placeRun(name, 1);
  });
  runs.forEach(({name, bytes}) => placeRun(name, bytes));
  this.variableUsage = {
    console7800: true,
    letters: {used: placed.letter.length, available: LETTERS.length},
    varSlots: {used: placed.varSlot.length, available: VAR_SLOTS.length},
    extraRam: {used: extra - EXTRA_RAM_START, available: EXTRA_RAM_END + 1 - EXTRA_RAM_START},
    cartRam: {used: cart - CART_RAM_START_7800, available: cartRam ? this.cartRamEnd + 1 - CART_RAM_START_7800 : 0},
    superchip: {used: 0, available: 0},
    superchipRw: {used: 0, available: 0},
    dpcPlus: {used: 0, available: 0},
    letterAssignments: placed.letter,
    varSlotAssignments: placed.varSlot,
    extraRamAssignments: placed.extraRam,
    cartRamAssignments: placed.cartRam,
  };
  if (extra - 1 > EXTRA_RAM_END) {
    throw new Error(`Too many variables for the Atari 7800: ${extra - EXTRA_RAM_START} bytes past var99, and the RAM from $2200 has 1536` +
      (cartRam ? ' (the cartridge\'s 16K of RAM from $4000 is full too).' : '. A ROM size that ends in RAM (Options tab) adds 16K more.'));
  }
  return dims;
};

// The controllers the controller blocks read (asked 2026-12-17; b7800/blocks.js input_controller_get): changecontrol for each port, and
// 7800basic's options for them: both paddles of a port read (paddlepair), only X of a trak-ball or a mouse read (trakxonly, mousexonly:
// less time a frame). A port has one controller: one read as two kinds, as a keypad too, or the right one while the AtariVox is in it, is
// an error.
const CONTROLLER_NAMES_7800 = {paddle: 'paddles', driving: 'a driving controller', trakball: 'a trak-ball', stmouse: 'an ST mouse',
  amigamouse: 'an Amiga mouse'};
B7800.controllerSetup = function() {
  const options = [];
  const setup = [];
  const ports = [...this.controllersUsed.keys()].sort();
  ports.forEach((port) => {
    const {kinds} = this.controllersUsed.get(port);
    const side = port === '1' ? 'right' : 'left';
    if (kinds.size > 1) {
      throw new Error(`The controller blocks read the ${side} port (${port}) as ${[...kinds].map((kind) => CONTROLLER_NAMES_7800[kind]).join(' and ')}: ` +
        'a port has one controller.');
    }
    const [kind] = [...kinds];
    if (this.keypadsUsed.has(port)) throw new Error(`The ${side} port (${port}) is read as a keypad and as ${CONTROLLER_NAMES_7800[kind]}: a port has one controller.`);
    if (port === '1' && this.speech && (this.speech.used || this.speech.memory)) {
      throw new Error(`The right port (1) is read as ${CONTROLLER_NAMES_7800[kind]}, but the AtariVox blocks use it: put the controller in the left port (0).`);
    }
    setup.push(`changecontrol ${port} ${kind}`);
    this.controllerKinds[port] = kind;
  });
  const reads = ports.flatMap((port) => [...this.controllersUsed.get(port).reads]);
  if (reads.includes('paddleB')) options.push('set paddlepair on');
  const trakXOnly = reads.includes('trakballX') && !reads.includes('trakballY');
  if (trakXOnly) options.push('set trakxonly on');
  // (A driving controller is read by the mouse routine, its X alone.)
  const mouseXOnly = !reads.some((read) => /mouse.*Y$/.test(read));
  if (reads.some((read) => /mouse|driving/.test(read)) && mouseXOnly) options.push('set mousexonly on');
  // 7800basic reads these controllers in its interrupt at the top of the screen, the right port's and then the left's, each for a time
  // in 64-cycle steps (paddles: paddlerange + 11, 171; trak-balls and the mouse routine: 180, or 100 with X alone). Reads that go on past
  // the bottom of the screen meet the next interrupt there and the program stops, so when they take longer than the screen's lines (less
  // 16 and the top band's) the times are cut to fit, all by the same share: traktime, mousetime and paddlerange (a paddle then reads up to
  // its range).
  const kinds = ports.map((port) => [...this.controllersUsed.get(port).kinds][0]);
  const steps = {paddle: 171, trakball: trakXOnly ? 100 : 180, mouse: mouseXOnly ? 100 : 180};
  const stepsOf = (kind) => (kind === 'paddle' ? steps.paddle : kind === 'trakball' ? steps.trakball : steps.mouse);
  const total = kinds.reduce((sum, kind) => sum + stepsOf(kind), 0);
  let topLines = 0;
  try {
    topLines = Math.max(0, ...this.bandConfigs().configs.map((config) => config.top || 0)) * this.options.zoneHeight;
  } catch (e) {
    topLines = 0;
  }
  const budget = Math.floor(((this.options.screenHeight - 16 - topLines) * 114) / 64);
  if (total > budget) {
    const share = budget / total;
    const cut = (value) => Math.max(20, Math.floor(value * share));
    if (kinds.includes('paddle')) options.push(`set paddlerange ${cut(steps.paddle) - 11}`);
    if (kinds.includes('trakball')) options.push(`set traktime ${cut(steps.trakball)}`);
    if (kinds.some((kind) => /mouse|driving/.test(kind))) options.push(`set mousetime ${cut(steps.mouse)}`);
    this.warnings.push(`The controllers in both ports take longer to read than the screen has lines (${total} steps of 64 cycles, the screen ` +
      `${budget}): their read times are cut to fit${kinds.includes('paddle') ? ', and the paddles read up to ' + (cut(steps.paddle) - 11) : ''}.`);
  }
  return {options, setup};
};

B7800.finish = function(code) {
  // (The events, subroutines and functions were collected while their blocks were made; what is left is the blocks outside them.)
  const body = code;
  // (The Title screen update loop that draws the title, made first: the blocks of While title screen is showing are made in it.)
  const titleUpdate = this.eventCode('title_update');
  const titleLoop = this.titleLoopLines(titleUpdate);
  // (The project's variables that an enabled block names, by a variable field or by its id in a dropdown, as the bit blocks do.)
  const named = new Set();
  this.enabledBlocks.forEach((block) => block.inputList.forEach((input) => input.fieldRow.forEach((field) => {
    const value = field.getValue && field.getValue();
    if (typeof value === 'string') named.add(value);
  })));
  this.savedVariables.forEach((variable) => named.add(variable.getId()));
  const userNames = this.workspace.getAllVariables().filter((variable) => named.has(variable.getId()))
      .map((variable) => this.variableName(variable.getId()));
  // (A project with no blocks shows Player 0, Player 1 and the first background, as a new 2600 project does.)
  if (this.emptyProject) {
    this.spritesUsed.add(0).add(1);
    this.bg.used = true;
  }
  // (Made before the dims: its lines ask for the variables they use.)
  const background = this.backgroundProgram();
  const sprites = this.spriteProgram();
  const colors = this.colorEffectsProgram();
  const emptyStart = this.emptyProject ? this.emptyProjectStart() : [];
  const chars = this.characterGraphics();
  const score = this.scoreProgram(chars ? chars.digitBase : 0);
  const text = this.textProgram(chars ? chars.glyphBase : 0);
  const sound = this.soundProgram();
  const speech = this.speechProgram();
  // (The pictures' graphics go on from the sprites' last graphics block.)
  const pictures = this.pictureProgram(sprites ? sprites.blockUsed : undefined);
  const common = [this.commonGameLogic(), ...(sprites ? sprites.common : [])].join('\n');
  const drawn = [...(sprites ? sprites.drawn : []), ...this.shakeLines(), ...this.soundFrameLines(), ...this.speechFrameLines()].join('\n');
  // (The blocks of the graphics before the title's: whether the title's fit with them, see titleGraphics.)
  this.otherGraphicBlocks = graphicBlocks([...(chars ? chars.lines : []), ...(sprites ? sprites.graphics : []), ...(pictures ? pictures.graphics : []),
    ...(chars ? chars.laterLines : [])]).length;
  const title = this.titleProgram();
  const bands = this.bandsProgram();
  // (The bands' interrupts in the last bank when the title's pages are in separate banks, or code is in the other banks: bank 1 is not
  // there while one shows, or while that code runs.)
  const interruptsInLastBank = (title && title.interruptsInLastBank) || this.codeBanksShared;
  const bandsInLastBank = !!bands && interruptsInLastBank;
  // (The score timer's count of frames, in the bands' interrupt when there are bands.)
  const timerInterrupt = this.scoreTimerInterrupt().length && !(bands && bands.hasUserInterrupt) ?
    ['@userinterrupt', 'asm', ...this.scoreTimerInterrupt(), 'rts', 'end'].join('\n') : null;
  // (With code in the other banks, the place of the routines that call into them, see utils/code-banks-7800.js.)
  const lastBankCode = [...(title ? title.lastBankCode : []), ...(bandsInLastBank ? [bands.subroutines] : []),
    ...(timerInterrupt && interruptsInLastBank ? [timerInterrupt] : []),
    ...(this.codeBanks ? ['asm', '@_cbstubs', 'end'] : [])];
  // (The character sets and pictures packed: written out first, each by a separate program, see hooks/7800-compiler.js.)
  this.graphicPacks = [...(chars && chars.packed ? chars.packed.packs : []), ...(pictures ? pictures.packs : [])];
  this.graphicFiles = {...(chars ? chars.files : {}), ...(sprites ? sprites.files : {}), ...(pictures ? pictures.files : {}), ...(title ? title.files : {})};
  const subroutines = [...this.subroutines.entries()].map(([name, lines]) => [`@${name}`, lines, 'return'].join('\n'));
  this.drawFrames.forEach((game) => subroutines.push([`@${game ? '_drawframe' : '_drawframetitle'}`, ...this.frameLines(game), 'return'].join('\n')));
  if (this.options.doubleBuffer) subroutines.push(this.doubleBufferRoutine().join('\n'));
  if (background) subroutines.push(background.subroutines);
  subroutines.push(score.subroutines);
  if (text) subroutines.push(text.subroutines);
  if (sound) subroutines.push(sound.subroutines);
  if (speech) subroutines.push(speech.subroutines);
  // (With code in the other banks, the title's routines and the bands' interrupts stay in bank 1, before the routines that can move:
  // _ttshow switches the title's banks, and 7800basic calls the interrupts.)
  const pinnedSubroutines = [];
  if (title) (this.codeBanks ? pinnedSubroutines : subroutines).push(title.subroutines);
  if (bands && !bandsInLastBank) (this.codeBanks ? pinnedSubroutines : subroutines).push(bands.subroutines);
  if (timerInterrupt && !interruptsInLastBank) (this.codeBanks ? pinnedSubroutines : subroutines).push(timerInterrupt);
  const triggers = this.triggerProgram();
  if (triggers) subroutines.push(triggers);
  if (sprites) subroutines.push(sprites.subroutines.join('\n'));
  if (pictures) subroutines.push(pictures.subroutines);
  if (colors) subroutines.push(colors.subroutines.join('\n'));
  const functions = [...this.functions.values()];
  for (let i = this.preambleSlotsUsed; i > 0; i--) this.devVar(`_pv${i - 1}`);
  // The game number of the Game select blocks and the title's Game select card starts at 1.
  const gameNumberInit = this.titleGameSelect || this.enabledBlocks.some((block) => block.type.startsWith('gamenumber_')) ?
    [`${this.devVar('_gamenum')} = 1`] : [];
  const dims = this.variableDims(userNames);
  const tables = [...this.dataTablesUsed.values()].map(({name, values}) =>
    [`data ${name}`, ...chunkValues(values), 'end'].join('\n'));
  // (A data statement is its values after a jump over them: 3 bytes.)
  this.dataTablesUsed.forEach(({values}, id) => this.addRomBytes('data', id, values.length + 3));
  if (sprites) sprites.tables.forEach(([name, values]) => tables.push([`data ${name}`, ...chunkValues(values), 'end'].join('\n')));
  if (sprites) tables.push(sprites.asmTables.join('\n'));
  if (this.direction8.size) tables.push(['data _joydir8table', JOY_DIR8_TABLE.join(', '), 'end'].join('\n'));
  if (background) tables.push(background.asmTables);
  if (pictures && pictures.asmTables) tables.push(pictures.asmTables);
  if (text) tables.push(text.asmTables);
  if (sound) tables.push(sound.asmTables);
  if (speech && speech.asmTables) tables.push(speech.asmTables);
  if (title && title.tables) tables.push(title.tables);
  if (bands) tables.push(bands.tables);
  const options = this.options;
  const keypadSetup = [...this.keypadsUsed].sort().map((port) => `changecontrol ${port} keypad`);
  // (The emulator plugs a keypad into the port, see tools/js7800/worker-entry.js. The AtariVox's lines are the right port's, which a
  // keypad's row select drives: the two cannot share it.)
  this.keypadsUsed.forEach((port) => {
    if (port === '1' && this.speech && (this.speech.used || this.speech.memory)) {
      throw new Error('The right port (1) is read as a keypad, but the AtariVox blocks use it: read the keypad in the left port (0).');
    }
    this.controllerKinds[port] = 'keypad';
  });
  const controllers = this.controllerSetup();
  // (The characters first: they start a graphics block, see b7800/background.js.)
  // (The other character sets, each starting a graphics block, after the pictures: b7800/background.js characterGraphics.)
  const graphics = [...(chars ? chars.lines : []), ...(sprites ? sprites.graphics : []), ...(pictures ? pictures.graphics : []),
    ...(chars ? chars.laterLines : []), ...(title ? title.graphics : [])];
  // A bankswitched size: the graphics go in the last bank, which is always there (MARIA reads them while any bank is in), and the
  // program fills bank 1, which is never switched out: the layout of 32k, its code at $8000 and its graphics from $C000. In bank 1 the
  // graphics took the whole bank (two blocks of 8K with 16-line zones) and left no room for the program. The blocks the last bank has no
  // room for (16K: a block is 512 bytes a line of a zone, the graphics and the DMA hole after them) go in bank 1 after the program. Without
  // banks the blocks are all in place, before the program.
  const lastBank = lastBank7800(options.romSize);
  const blocks = graphicBlocks(graphics);
  // (See lastBankBlocks7800: it was 16K over a block's bytes, 4 with 8-line zones, and the fourth went below the bank.)
  const blocksInLastBank = lastBank ? lastBankBlocks7800(options.zoneHeight) : blocks.length;
  const lastBankGraphics = blocks.slice(0, blocksInLastBank).flatMap((block, i) => [...(i ? ['newblock'] : []), ...block]);
  // (With banksets the graphics are in the other half: the code of the last bank has its main area, and dmahole does nothing there.)
  const lastBankFull = !options.bankset && lastBankCode.length > 0 && blocks.length >= blocksInLastBank;
  // (No newblock before bank 1's first: 7800basic would count an empty block at $8000, where the program is.)
  const bank1Graphics = blocks.slice(blocksInLastBank).flatMap((block, i) => [...(i ? ['newblock'] : []), ...block]);
  if (options.mcpDevCart && lastBank) {
    this.warnings.push('Cartridge type is MCP dev cart: the program switches banks by writing $3000, which the emulators here do not ' +
      'follow (the first bank stays in), so a part that switches banks, such as a title screen\'s pages, will not run right in the ' +
      'preview. Use Standard to try the game here.');
  }
  const chipBlock = this.chipTableLines.length ? ['goto _chipend', 'asm', '@_chipstart', ...this.chipTableLines, '@_chipend_', 'end', '@_chipend', ''] : [];
  const program = [
    'rem Generated by VCS Game Maker for the Atari 7800 (7800basic).',
    `set romsize ${options.romSize}`,
    // (Banksets, the ROM Options checkbox: see hooks/rom-7800.js.)
    ...(options.bankset ? ['set bankset on'] : []),
    // (The ROM Options' Cartridge type: the MCP developer cart, see hooks/rom-7800.js CART_TYPES_7800.)
    ...(options.mcpDevCart ? ['set mcpdevcart on'] : []),
    `set zoneheight ${options.zoneHeight}`,
    `set screenheight ${options.screenHeight}`,
    ...(speech ? speech.options : []),
    ...(sound && sound.options ? sound.options : []),
    // (The tiles and the score's digits are characters 2 bytes wide, unless Double-wide tiles is off: before displaymode, which reads it.)
    ...(chars && this.options.charBytes === 2 ? ['set doublewide on'] : []),
    // (The Options tab's Pause button, Zone protection and Frame time color, see hooks/rom-7800.js.)
    ...(options.pausesGame ? [] : ['set pauseroutine off']),
    ...(options.zoneProtection ? ['set zoneprotection on'] : []),
    // (set debug color defines DEBUGCOLOR, but the routines of this 7800basic test DEBUGWAITCOLOR: a const defines that too.)
    ...(options.debugColor ? ['set debug color', 'const DEBUGWAITCOLOR = 1'] : []),
    // (Save game and Load game: 7800basic's saving to a SaveKey, AtariVox or High Score Cart, under the Options tab's game ID.)
    ...(this.saveGameUsed ? [`set hssupport $${saveGameIdOf(this.config)}`] : []),
    ...controllers.options,
    // (With code in the other banks, the chip tables first, where each code bank has its copy: see utils/code-banks-7800.js.)
    ...(this.codeBanks ? chipBlock : []),
    `displaymode ${options.displayMode}`,
    '',
    ...dims,
    ...(background ? background.dims : []),
    '',
    ...(lastBank ? [] : lastBankGraphics),
    '',
    // (Banksets: the tables the graphics chip reads, see chipTables.)
    ...(this.codeBanks ? [] : chipBlock),
    ...keypadSetup,
    ...controllers.setup,
    `BACKGRND = ${this.startScreenColor}`,
    // (The palettes: the sprites', the tiles' and the score's.)
    ...(sprites || chars || pictures ? palettes7800Of(this.config).flatMap((palette, p) => palette.map((color, c) =>
      `P${p}C${c + 1} = $${color.toString(16).toUpperCase().padStart(2, '0')}`)) : []),
    ...(colors ? colors.setup : []),
    ...(background ? background.setup : []),
    ...(sprites ? sprites.setup : []),
    ...emptyStart,
    ...(chars ? [`characterset ${chars.name}`] : []),
    ...score.setup,
    ...this.scoreTimerSetup(),
    ...(text ? text.setup : []),
    ...(sound ? sound.setup : []),
    ...(title ? title.setup : []),
    ...(bands ? bands.setup : []),
    ...gameNumberInit,
    '',
    'rem Event: system_start.',
    this.eventCode('system_start'),
    '',
    '@fullgameloop',
    '@title_start_begin',
    ...this.titleStartLines(),
    this.eventCode('title_start'),
    ...this.titleStartEndLines(),
    '',
    // (Title screen update is a loop when it has blocks; without, the title screen goes straight on to the game, as on the 2600.)
    ...(titleLoop || ['@title_update_begin', ...(titleUpdate ? [...this.frameLines(), titleUpdate, 'goto title_update_begin'] : [])]),
    '',
    '@gameplay_start_begin',
    ...this.titleLeaveLines(),
    this.eventCode('gameplay_start'),
    '',
    'rem Main loop: one frame of the game each time round.',
    '@main',
    ...this.frameLines(true),
    this.eventCode('gameplay_update'),
    body,
    'goto main',
    '',
    '@gameover_start_begin',
    ...this.titleLeaveLines(),
    this.eventCode('gameover_start'),
    '@gameover_update_begin',
    this.eventCode('gameover_update'),
    'goto fullgameloop',
    '',
    ...pinnedSubroutines,
    // (With code in the other banks, the marks of the routines that can move and of the tables, see utils/code-banks-7800.js.)
    ...(this.codeBanks ? ['@_cbmove_s'] : []),
    'rem The work of every frame, before it is drawn.',
    '@commongamelogic',
    common,
    'return',
    '',
    'rem The sprites plotted, and the sound.',
    '@_framedraw',
    drawn,
    'return',
    '',
    ...subroutines,
    '',
    ...functions,
    '',
    ...(this.codeBanks ? ['@_cbmove_e', '@_cbtab_s'] : []),
    ...tables,
    ...(this.codeBanks ? ['@_cbtab_e'] : []),
    '',
    // (The title's pages in separate banks after bank 1; the code that must be in the last bank: 7800basic puts the last bank's blocks
    // of graphics at its top, so with fewer than it holds the code goes in the main area below them, and with all of them, which leave
    // no main area, in the DMA hole after the first. One block at the top has no hole after it that 7800basic fills: the code there
    // was left out, "Unknown Mnemonic 'jsr _ttshow'".)
    ...(lastBank ? [...bank1Graphics, ...(title ? title.banks : []), '', `bank ${lastBank}`,
      ...(lastBankFull ? [] : lastBankCode), ...lastBankGraphics,
      ...(lastBankFull ? ['dmahole 0 noflow', ...lastBankCode] : []), ''] : []),
  ].join('\n');
  return normalize(this.resolveObjectSlots(program)) + '\n';
};

// The start of a project with no blocks, the 2600's starting game: the green background ($C4, see BACKGRND), the first background
// (its border of the white starting tile, see utils/tiles-7800.js), Player 0 (palette 0, red) and Player 1 (palette 1, blue) where a
// new 2600 project has them: x 75, the bottom of Player 0 on line 150 and of Player 1 on line 50, running animation 0.
B7800.emptyProjectStart = function() {
  const height = ((this.spriteGraphicsMade && this.spriteGraphicsMade.animations[0]) || {height: 0}).height;
  const at = (table, index) => `${this.devVar(table)}[${index}]`;
  return [
    `${at('_sprx', 0)} = 75`, `${at('_spry', 0)} = ${Math.max(0, 150 - height)}`,
    `${at('_sprx', 1)} = 75`, `${at('_spry', 1)} = ${Math.max(0, 50 - height)}`, `${at('_sprp', 1)} = 1`,
    `${this.devVar('_bgnew')} = 1`, 'gosub _bgselect',
  ];
};

// The 8-way direction of a joystick by its pressed directions (up 1, down 2, left 4, right 8): 0 up, 1 up-right ... 7 up-left, 255 none.
const JOY_DIR8_TABLE = [255, 0, 4, 255, 6, 7, 5, 255, 2, 1, 3, 255, 255, 255, 255, 255];

const chunkValues = (values) => {
  const rows = [];
  for (let i = 0; i < values.length; i += 16) rows.push(values.slice(i, i + 16).join(', '));
  return rows.length ? rows : ['0'];
};

installBlocks(Blockly, B7800);
installSprites(Blockly, B7800);
installSpriteLoop(Blockly, B7800);
installMotion(Blockly, B7800);
installBackground(Blockly, B7800);
installSolid(Blockly, B7800);
installPathfind(Blockly, B7800);
installScore(Blockly, B7800);
installScoreTimer(Blockly, B7800);
installText(Blockly, B7800);
installSound(Blockly, B7800);
installSpeech(Blockly, B7800);
installTriggers(Blockly, B7800);
installSpriteEffects(Blockly, B7800);
installPfDraw(Blockly, B7800);
installTitle(Blockly, B7800);
installBands(Blockly, B7800);
installPictures(Blockly, B7800);

// Whether a 7800 project has the block (it has code here): the toolbox of a 7800 project shows only these (see filterToolboxFor7800).
export const supports7800 = (type) => typeof B7800.forBlock[type] === 'function';

// The toolbox XML with only the blocks a 7800 project has, and without the categories that are left empty (the Variables category,
// filled by code, stays; its blocks are filtered where it is filled, see BlocklyComponent.vue).
export const filterToolboxFor7800 = (xmlText) => {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  // (A sprite's color is a palette number on the 7800 (0 to 7), not a color: a Color block in a Player color block becomes the number 0.)
  [...doc.getElementsByTagName('shadow')].filter((shadow) => shadow.getAttribute('type') === 'color_get').forEach((shadow) => {
    const owner = shadow.parentNode && shadow.parentNode.parentNode;
    const field = owner && [...owner.children].find((child) => child.tagName === 'field' && child.getAttribute('name') === 'VAR');
    if (!owner || owner.getAttribute('type') !== 'sprite_player_set' || !field || !/realcolor/.test(field.textContent)) return;
    const number = doc.createElementNS(shadow.namespaceURI, 'shadow');
    number.setAttribute('type', 'math_number');
    const num = doc.createElementNS(shadow.namespaceURI, 'field');
    num.setAttribute('name', 'NUM');
    num.textContent = '0';
    number.appendChild(num);
    shadow.parentNode.replaceChild(number, shadow);
  });
  // (A block goes when it, or a block inside it, is not one of them: a ready-made stack keeps working.)
  const supportedWithin = (block) => supports7800(block.getAttribute('type')) &&
    [...block.getElementsByTagName('block'), ...block.getElementsByTagName('shadow')].every((inner) => supports7800(inner.getAttribute('type')));
  [...doc.getElementsByTagName('block')].filter((block) => block.parentNode.tagName === 'category' && !supportedWithin(block))
      .forEach((block) => block.parentNode.removeChild(block));
  // (Innermost first, so a category whose sub-categories all went goes too.)
  [...doc.getElementsByTagName('category')].reverse().forEach((category) => {
    if (category.getAttribute('custom') || category.getAttribute('kind') === 'search') return;
    if (![...category.children].some((child) => child.tagName === 'block' || child.tagName === 'category')) category.parentNode.removeChild(category);
  });
  return new XMLSerializer().serializeToString(doc);
};

export default B7800;
