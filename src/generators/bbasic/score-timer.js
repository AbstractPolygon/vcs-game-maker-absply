'use strict';

// The score layout that is a timer (the Score tab's Score layout, or Set score layout to timer; asked 2026-12-30): M:SS.T in the six places of the
// score, counting up or down by itself. The time is three bytes in the form the score is drawn from, a digit in each half byte: the minutes and the
// colon (glyph 10), the two digits of the seconds, the dot (glyph 11) and the tenths; the two glyphs are put after the ten digits of the score fonts
// (withTimerGlyphs in utils/score-font.js). No kernel knows of it: while the timer shows, its three bytes and the score's are exchanged right
// before drawscreen and again right after it (scoreTimerSwap), so the kernel draws the time and the score is kept.
import {useConfigurationStorage} from '../../hooks/project';
import {tvFramesPerSecond} from '../../utils/tv-standard';
import {TIMER_COLON_GLYPH, TIMER_DOT_GLYPH} from '../../utils/score-font';
import {cycleScoreOn} from '../../utils/pxe';
import {scoreTimerLayoutOf} from './score-layout';
import {flagPoolBit, flagPoolVar} from './flag-pool';

export const SCORE_TIMER_BLOCKS = ['score_timer_set', 'score_timer_count', 'score_timer_get', 'score_timer_done'];
export const SCORE_TIMER_FLAGS_FAMILY = 'scoreTimerFlags';
const [RUN, DOWN, SHOWN, DONE] = [0, 1, 2, 3];
// The bytes: the minutes in the high half with the colon, the seconds, the dot with the tenths, and the frames left in this tenth.
const BYTES = {
  Minutes: 'the minutes (high digit) and the colon',
  Seconds: 'the seconds, two decimal digits',
  Tenths: 'the dot and the tenths of a second (low digit)',
  Frames: 'the frames left in this tenth of a second',
  Number: 'the seconds as a number, for the Score timer seconds block',
};
const byteName = (part) => `scoreTimer${part}`;
const COLON = TIMER_COLON_GLYPH;
const DOT = TIMER_DOT_GLYPH * 16;
export const timerHex = (n) => `$${n.toString(16).toUpperCase().padStart(2, '0')}`;

// A time as the timer's three bytes: numbers over 9 minutes, 59 seconds or 9 tenths are taken as those.
export const timerBytesOf = (minutes, seconds, tenths) => {
  const upTo = (n, most) => Math.max(0, Math.min(most, Math.round(n) || 0));
  const s = upTo(seconds, 59);
  return [upTo(minutes, 9) * 16 + COLON, Math.floor(s / 10) * 16 + s % 10, DOT + upTo(tenths, 9)];
};
// A number the program works out, in A, as one of the three bytes (part 0 to 2), left in A. (scratch: a byte.)
export const timerByteAsm = (part, scratch, label) => {
  if (part !== 1) {
    return ['cmp #10', `bcc ${label('a')}`, 'lda #9', `@${label('a')}`, ...(part === 0 ? ['asl', 'asl', 'asl', 'asl', `ora #${timerHex(COLON)}`] : [`ora #${timerHex(DOT)}`])];
  }
  return ['cmp #60', `bcc ${label('a')}`, 'lda #59', `@${label('a')}`, 'ldx #0', `@${label('b')}`, 'cmp #10', `bcc ${label('c')}`, 'sbc #10', 'inx',
    `bne ${label('b')}`, `@${label('c')}`, `sta ${scratch}`, 'txa', 'asl', 'asl', 'asl', 'asl', `ora ${scratch}`];
};
// One tenth of a second on: m, s and t the three bytes, down {byte, mask} the flag for counting down; goes to `end` when the time ran out (at 0:00.0
// counting down, past 9:59.9 counting up, where the time stays), else falls through or goes to `done`.
export const timerStepAsm = ({m, s, t, down, end, done, label}) => [
  `lda ${down.byte}`, `and #${down.mask}`, `beq ${label('up')}`,
  `lda ${t}`, 'and #$0F', `bne ${label('tenth')}`,
  `lda ${s}`, `bne ${label('second')}`,
  `lda ${m}`, 'cmp #$10', `bcs ${label('minute')}`, `jmp ${end}`,
  `@${label('minute')}`, 'sbc #$10', `sta ${m}`, 'lda #$59', `bne ${label('seconds')}`,
  `@${label('second')}`, 'sed', 'sec', 'sbc #1', 'cld',
  `@${label('seconds')}`, `sta ${s}`, `lda #${timerHex(DOT + 9)}`, `sta ${t}`, `jmp ${done}`,
  `@${label('tenth')}`, `dec ${t}`,
  `lda ${t}`, 'and #$0F', `ora ${s}`, `bne ${label('left')}`, `lda ${m}`, 'cmp #$10', `bcs ${label('left')}`, `jmp ${end}`,
  `@${label('left')}`, `jmp ${done}`,
  `@${label('up')}`, `lda ${t}`, `cmp #${timerHex(DOT + 9)}`, `beq ${label('carry')}`, `inc ${t}`, `jmp ${done}`,
  `@${label('carry')}`, `lda ${s}`, 'cmp #$59', `bne ${label('add')}`,
  `lda ${m}`, 'cmp #$90', `bcc ${label('next')}`, `jmp ${end}`,
  `@${label('next')}`, 'adc #$10', `sta ${m}`, 'lda #0', `beq ${label('zero')}`,
  `@${label('add')}`, 'sed', 'clc', 'adc #1', 'cld',
  `@${label('zero')}`, `sta ${s}`, `lda #${timerHex(DOT)}`, `sta ${t}`,
];

// The seconds s (two decimal digits) as a number in n: 6 less for each ten (the tens' 16 made 8 and 2).
const secondsNumberAsm = (s, n) => [`lda ${s}`, 'and #$F0', 'lsr', `sta ${n}`, 'lsr', 'lsr', 'clc', `adc ${n}`, `sta ${n}`, `lda ${s}`, 'and #$0F', 'clc',
  `adc ${n}`, `sta ${n}`];

export default (Blockly) => {
  const B = Blockly.BBasic;
  const config = () => (useConfigurationStorage() && useConfigurationStorage().value) || {};
  const v = (part) => B.nameDB_.getName(byteName(part), Blockly.Names.DEVELOPER_VARIABLE_TYPE);
  const flagByte = () => B.nameDB_.getName(flagPoolVar(SCORE_TIMER_FLAGS_FAMILY), Blockly.Names.DEVELOPER_VARIABLE_TYPE);
  const flag = (bit) => `${flagByte()}{${flagPoolBit(SCORE_TIMER_FLAGS_FAMILY, bit)}}`;
  const maskOf = (bit) => 1 << flagPoolBit(SCORE_TIMER_FLAGS_FAMILY, bit);
  const labels = (kind) => {
    const number = B.blockNumbers.next(kind);
    return (name) => `_${kind}_${number}_${name}`;
  };

  // What the project uses of the timer, known before the variables are given out: {used, first: the timer is the layout the game starts with, shown:
  // it can be on the screen, switched: the game can show the score too, counts: a block starts it, done: a block asks whether it ran out, seconds: a block reads the seconds}, or null.
  B.scanScoreTimer = function(workspace) {
    const cfg = config();
    const blocks = workspace.getAllBlocks(false).filter((block) => block.isEnabled());
    const types = new Set(blocks.map((block) => block.type));
    const layout = scoreTimerLayoutOf(cfg, [...(this.scoreLayoutsUsed || [])]);
    // (The cycle score and the scanline count write the score every frame, for themselves.)
    const shown = layout.used && !cycleScoreOn(cfg) && !cfg.enableScanlinesDebug;
    const used = shown || SCORE_TIMER_BLOCKS.some((type) => types.has(type));
    this.scoreTimer = used ? {first: shown && layout.first, shown, switched: shown && layout.switched, counts: types.has('score_timer_count'),
      done: types.has('score_timer_done'), seconds: blocks.some((block) => block.type === 'score_timer_get' && block.getFieldValue('PART') === 'seconds')} : null;
    return this.scoreTimer;
  };
  B.scoreTimerFlagBits = function() {
    const timer = this.scoreTimer;
    if (!timer) return [];
    return [...(timer.counts ? [RUN, DOWN] : []), ...(timer.switched ? [SHOWN] : []), ...(timer.done ? [DONE] : [])];
  };
  B.reserveScoreTimer = function(reserve) {
    if (!this.scoreTimer) return;
    if (this.scoreTimerFlagBits().length) reserve(flagPoolVar(SCORE_TIMER_FLAGS_FAMILY), undefined, 'score timer: a bit each for counting, down, showing and ran out');
    Object.entries(BYTES).filter(([part]) => (part !== 'Frames' || this.scoreTimer.counts) && (part !== 'Number' || this.scoreTimer.seconds))
        .forEach(([part, text]) => reserve(byteName(part), undefined, `score timer: ${text}`));
  };
  const framesATenth = () => Math.round(tvFramesPerSecond(config()) / 10);

  // The start of the program: 0:00.0, not counting (blocks as the generators give them).
  B.scoreTimerSetup = function() {
    if (!this.scoreTimer) return '';
    const [m, , t] = timerBytesOf(0, 0, 0);
    return [`${v('Minutes')} = ${m}`, `${v('Seconds')} = 0`, `${v('Tenths')} = ${t}`,
      ...(this.scoreTimer.seconds ? [`${v('Number')} = 0`] : []),
      ...(this.scoreTimer.counts ? [`${v('Frames')} = ${framesATenth()}`] : []),
      ...(this.scoreTimer.switched && this.scoreTimer.first ? [`${flag(SHOWN)} = 1`] : [])].join('\n');
  };
  // Every frame of the game, before it is drawn: a frame off this tenth, and at its end the time a tenth on.
  B.scoreTimerChecks = function() {
    const timer = this.scoreTimer;
    if (!timer || !(timer.counts || timer.done)) return '';
    const label = (name) => `_scoretimer_${name}`;
    const flags = flagByte();
    const lines = ['asm', ...(timer.done ? [`lda ${flags}`, `and #${255 - maskOf(DONE)}`, `sta ${flags}`] : [])];
    if (timer.counts) {
      lines.push(`lda ${flags}`, `and #${maskOf(RUN)}`, `bne ${label('run')}`, `jmp ${label('done')}`,
          `@${label('run')}`, `dec ${v('Frames')}`, `beq ${label('step')}`, `jmp ${label('done')}`,
          `@${label('step')}`, `lda #${framesATenth()}`, `sta ${v('Frames')}`,
          ...timerStepAsm({m: v('Minutes'), s: v('Seconds'), t: v('Tenths'), down: {byte: flags, mask: maskOf(DOWN)}, end: label('end'), done: label('stepped'), label}),
          `@${label('stepped')}`, ...(timer.seconds ? secondsNumberAsm(v('Seconds'), v('Number')) : []), `jmp ${label('done')}`,
          `@${label('end')}`, `lda ${flags}`, `and #${255 - maskOf(RUN)}`, ...(timer.done ? [`ora #${maskOf(DONE)}`] : []), `sta ${flags}`,
          `@${label('done')}`);
    }
    return [...lines, '@end'].join('\n');
  };
  // The timer's bytes and the score's exchanged, when the timer shows: '' when it never does. Right before every drawscreen and right after it.
  B.scoreTimerSwap = function() {
    const timer = this.scoreTimer;
    if (!timer || !timer.shown) return '';
    const label = labels('scoretimerswap');
    return ['asm', ...(timer.switched ? [`lda ${flagByte()}`, `and #${maskOf(SHOWN)}`, `beq ${label('off')}`] : []),
      ...['Minutes', 'Seconds', 'Tenths'].flatMap((part, i) => {
        const score = i ? `score+${i}` : 'score';
        return [`lda ${score}`, `ldx ${v(part)}`, `sta ${v(part)}`, `stx ${score}`];
      }), ...(timer.switched ? [`@${label('off')}`] : []), '@end'].join('\n');
  };
  B.drawscreenLines = function() {
    return [this.scoreTimerSwap(), 'drawscreen', this.scoreTimerSwap()].filter(Boolean).join('\n');
  };
  // Set score layout: whether the timer shows.
  B.scoreTimerShowLine = function(on) {
    return this.scoreTimer && this.scoreTimer.switched ? `${flag(SHOWN)} = ${on ? 1 : 0}\n` : '';
  };

  B.forBlock['score_timer_set'] = function(block) {
    const codes = ['MIN', 'SEC', 'TENTHS'].map((name) => B.valueToCode(block, name, B.ORDER_ASSIGNMENT) || '0');
    const bytes = timerBytesOf(...codes.map((code) => parseInt(code, 10)));
    const label = labels('scoretimerset');
    const number = !B.scoreTimer.seconds ? '' : /^\s*\d+\s*$/.test(codes[1]) ? `${v('Number')} = ${bytes[1] - (bytes[1] >> 4) * 6}\n` :
      ['asm', ...secondsNumberAsm(v('Seconds'), v('Number')), '@end\n'].join('\n');
    return codes.map((code, i) => {
      const target = v(['Minutes', 'Seconds', 'Tenths'][i]);
      if (/^\s*\d+\s*$/.test(code)) return `${target} = ${bytes[i]}`;
      return [`temp1 = ${code}`, 'asm', 'lda temp1', ...timerByteAsm(i, 'temp1', (name) => label(name + i)), `sta ${target}`, '@end'].join('\n');
    }).join('\n') + '\n' + number + (B.scoreTimer.counts ? `${v('Frames')} = ${framesATenth()}\n` : '');
  };
  B.forBlock['score_timer_count'] = function(block) {
    const action = block.getFieldValue('ACTION');
    if (action === 'stop') return `${flag(RUN)} = 0\n`;
    return `${flag(DOWN)} = ${action === 'down' ? 1 : 0}\n${flag(RUN)} = 1\n`;
  };
  B.forBlock['score_timer_get'] = function(block) {
    const part = block.getFieldValue('PART');
    if (part === 'minutes') return [`${v('Minutes')} / 16`, B.ORDER_DIVISION];
    if (part === 'tenths') return [`(${v('Tenths')} & 15)`, B.ORDER_ATOMIC];
    return [v('Number'), B.ORDER_ATOMIC];
  };
  B.forBlock['score_timer_done'] = function() {
    return [flag(DONE), B.ORDER_ATOMIC];
  };
};
