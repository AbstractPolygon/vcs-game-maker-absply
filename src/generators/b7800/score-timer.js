'use strict';

// The score layout that is a timer, for an Atari 7800 project: the 2600's (generators/bbasic/score-timer.js, whose three bytes and lines this
// uses) with the parts that differ. The digits the score is drawn from are the timer's bytes while it shows (scoreSourceLines, for _scoreplot in
// b7800/score.js), so nothing is exchanged. A game's loop can take more than one frame here, so the frames are counted by 7800basic's
// interrupt of every frame (userinterrupt, off the screen: _sctn), but for the paused ones, and the work of the frame takes those that went by
// since the last time. A tenth of a second is 6 frames, or 5 on a PAL console.
import {timerByteAsm, timerBytesOf, timerHex, timerStepAsm, SCORE_TIMER_BLOCKS} from '../bbasic/score-timer';
import {scoreTimerLayoutOf} from '../bbasic/score-layout';
import {setTimerGlyphs} from '../../utils/score-font';
import {scoreShown7800} from '../../utils/tiles-7800';

export default (Blockly, B) => {
  const {forBlock} = B;
  const v = (part) => B.devVar(part);
  // (The three bytes, side by side as the score's are: in assembly, and as 7800basic writes them.)
  const time = () => B.devVar('_sctime', 3);
  const [M, S, T] = [0, 1, 2];
  const at = (i) => (i ? `${time()}+${i}` : time());
  const bit = (key) => {
    const ref = B.flagBit('sctimer', key);
    const [, byte, index] = /^(.*)\{(\d)\}$/.exec(ref);
    return {ref, byte, mask: 1 << Number(index)};
  };

  // (Known before the blocks are generated: see the fields of generators/bbasic/score-timer.js.)
  B.scoreTimerScan = function(config) {
    const types = new Set(this.enabledBlocks.map((block) => block.type));
    const layout = scoreTimerLayoutOf(config, this.scoreLayoutsUsed || []);
    const shown = layout.used && scoreShown7800(config);
    const used = shown || SCORE_TIMER_BLOCKS.some((type) => types.has(type));
    this.scoreTimer = used ? {first: shown && layout.first, shown, switched: shown && layout.switched, counts: types.has('score_timer_count'),
      done: types.has('score_timer_done')} : null;
    setTimerGlyphs(shown);
  };
  B.scoreTimerSetup = function() {
    const timer = this.scoreTimer;
    if (!timer) return [];
    const bytes = timerBytesOf(0, 0, 0);
    return [...bytes.map((byte, i) => `${time()}[${i}] = ${timerHex(byte)}`), ...(timer.counts ? [`${v('_sctf')} = 6`] : []),
      ...(timer.switched && timer.first ? [`${bit('shown').ref} = 1`] : [])];
  };
  // The interrupt of every frame (part of the bands' when there are bands, see b7800/bands.js).
  B.scoreTimerInterrupt = function() {
    return this.scoreTimer && this.scoreTimer.counts ? ['lda pausestate', 'bne _sctpaused', `inc ${v('_sctn')}`, '@_sctpaused'] : [];
  };
  // Every loop of the game: the frames that went by (_sctn less the count of the last time, _sctl), and a tenth on for each full tenth.
  B.scoreTimerLines = function() {
    const timer = this.scoreTimer;
    if (!timer || !(timer.counts || timer.done)) return [];
    const label = (name) => `_sct${name}`;
    const done = timer.done ? bit('done') : null;
    const lines = ['asm', ...(done ? [`lda ${done.byte}`, `and #${255 - done.mask}`, `sta ${done.byte}`] : [])];
    if (timer.counts) {
      const [run, down] = [bit('run'), bit('down')];
      lines.push(`lda ${v('_sctn')}`, `cmp ${v('_sctl')}`, `beq ${label('no')}`, `inc ${v('_sctl')}`,
          `lda ${run.byte}`, `and #${run.mask}`, `beq ${label('again')}`, `dec ${v('_sctf')}`, `bne ${label('again')}`,
          'lda #6', 'ldx paldetected', `beq ${label('ntsc')}`, 'lda #5', `@${label('ntsc')}`, `sta ${v('_sctf')}`, `jmp ${label('step')}`,
          `@${label('again')}`, `jmp ${label('loop')}`, `@${label('no')}`, `jmp ${label('off')}`,
          `@${label('step')}`,
          ...timerStepAsm({m: at(M), s: at(S), t: at(T), down, end: label('end'), done: label('loop'), label}),
          `jmp ${label('loop')}`,
          `@${label('end')}`, `lda ${run.byte}`, `and #${255 - run.mask}`, `sta ${run.byte}`,
          ...(done ? [`lda ${done.byte}`, `ora #${done.mask}`, `sta ${done.byte}`] : []), `jmp ${label('loop')}`, `@${label('off')}`);
      lines.splice(lines.indexOf(`lda ${v('_sctn')}`), 0, `@${label('loop')}`);
    }
    return [...lines, 'end'];
  };
  // The digits as characters, from digitLines (the loop that writes the score's): the score's, the timer's, or a loop for each and a test of
  // which shows. (The title screen's Score card shows the score.)
  B.scoreSourceLines = function(digitLines) {
    const timer = this.scoreTimer;
    if (!timer || !timer.shown) return digitLines;
    const ofTime = digitLines.map((line) => line.replace('score0', time()).replace('_scoreplot1', '_scoreplott'));
    const bitOf = (ref) => {
      const [, byte, index] = /^(.*)\{(\d)\}$/.exec(ref);
      return [`lda ${byte}`, `and #${1 << Number(index)}`];
    };
    const tests = [...(this.titleScoreCard ? [...bitOf(this.flagBit('tt', 'pal')), 'bne _scoreplots'] : []),
      ...(timer.switched ? [...bitOf(bit('shown').ref), 'bne _scoreplotu'] : [])];
    if (!tests.length) return ofTime;
    return [...tests, ...(timer.switched ? [] : ['jmp _scoreplotu']), '@_scoreplots', ...digitLines, 'jmp _scoreplotd', '@_scoreplotu', ...ofTime, '@_scoreplotd'];
  };
  B.scoreTimerShowLine = function(on) {
    return this.scoreTimer && this.scoreTimer.switched ? `${bit('shown').ref} = ${on ? 1 : 0}\n` : '';
  };

  forBlock['score_timer_set'] = function(block) {
    const codes = ['MIN', 'SEC', 'TENTHS'].map((name) => B.valueToCode(block, name, B.ORDER_ASSIGNMENT) || '0');
    const bytes = timerBytesOf(...codes.map((code) => parseInt(code, 10)));
    return codes.map((code, i) => {
      if (/^\s*\d+\s*$/.test(code)) return `${time()}[${i}] = ${timerHex(bytes[i])}`;
      const names = {};
      const label = (name) => names[name] || (names[name] = B.newLabel('scts'));
      return [`temp1 = ${code}`, 'asm', 'lda temp1', ...timerByteAsm(i, 'temp1', label), `sta ${at(i)}`, 'end'].join('\n');
    }).join('\n') + '\n' + (B.scoreTimer.counts ? `${v('_sctf')} = 6\n` : '');
  };
  forBlock['score_timer_count'] = function(block) {
    const action = block.getFieldValue('ACTION');
    if (action === 'stop') return `${bit('run').ref} = 0\n`;
    return `${bit('down').ref} = ${action === 'down' ? 1 : 0}\n${bit('run').ref} = 1\n`;
  };
  forBlock['score_timer_get'] = function(block) {
    const part = block.getFieldValue('PART');
    const result = B.preambleResult();
    const asm = part === 'minutes' ? [`lda ${at(M)}`, 'lsr', 'lsr', 'lsr', 'lsr'] : part === 'tenths' ? [`lda ${at(T)}`, 'and #$0F'] :
      // (Two decimal digits as a number: the tens' 16 each made 8 and 2.)
      [`lda ${at(S)}`, 'and #$F0', 'lsr', 'sta temp1', 'lsr', 'lsr', 'clc', 'adc temp1', 'sta temp1', `lda ${at(S)}`, 'and #$0F', 'clc', 'adc temp1'];
    return [['asm', ...asm, `sta ${result}`, 'end', result].join('\n'), B.ORDER_ATOMIC];
  };
  forBlock['score_timer_done'] = function() {
    return [bit('done').ref, B.ORDER_ATOMIC];
  };
};
