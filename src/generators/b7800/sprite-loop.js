'use strict';

// The sprites' work of every frame of an Atari 7800 project, in assembly (asked 2026-12-29; see b7800/sprites.js for the table of the
// sprites). In two parts, as the graphics chip leaves about 8000 cycles a frame to write the display lists in (at 192 lines; the time the
// screen is not shown):
// - The animation steps (spriteStepLines), with the rest of the frame's logic, before the frame waits for the screen to end.
// - The plotting (spriteDrawLines), after it. It writes the display list entries plotsprite of 7800basic writes, 5 bytes each: a sprite
//   on a zone's first line is one entry a zone it covers, any other has one more, its lines in the zone under it (their page a zone's
//   lines back, so the lines above them read the DMA hole). Each entry goes at the end of its zone's list (dlend). Its values come from
//   tables: by animation the page of its graphics (_animhi), its width (_animwide, as the display list has it), its graphics mode
//   (_animmode, when they are not all the same) and its zones less 1 (_animrows, when one is taller than a zone); by frame the low byte
//   of its graphics (_framelo).
// temp1 to temp6 are as plotsprite has them: the graphics' low byte and page (with the lines down in the zone), the palette and width, x, y and
// the mode; temp7 the zones less 1, temp8 and temp9 the zones left and the low byte of a sprite taller than a zone.
export default (Blockly, B) => {
  const v = (name) => B.devVar(name);
  const bitOf = (flag) => {
    const [, byte, bit] = /^(.*)\{(\d+)\}$/.exec(flag);
    return {byte, mask: 1 << Number(bit)};
  };
  const asm = (lines) => ['asm', ...B.longBranches(lines), 'end'];

  // The animations move on: a frame's time counted down, then the next frame, the first again after the last (or, played once, it stays there,
  // with bits 2 and 3 of its state set; bit 3 is cleared the frame after). Not the ones played to their end or paused.
  B.spriteStepLines = function({count, listed, gaps, framePalettes}) {
    const still = 4 | (this.spritePlayback ? 16 : 0);
    const [s, t, f, a] = ['_sprs', '_sprt', '_sprf', '_spra'].map(v);
    // (With numbers left out Y goes over the list of the sprites: kept while a new frame is set.)
    const back = gaps ? ['ldy temp1'] : [];
    return asm([...(gaps ? [`ldy #${listed - 1}`, '@_sprstep', 'ldx _sprlist,y'] : [`ldx #${count - 1}`, '@_sprstep']),
      `lda ${s},x`, `and #${still | 8}`, 'bne _sprstep2',
      '@_sprstep1', `lda ${t},x`, 'beq _sprstep4', `dec ${t},x`,
      '@_sprstep3', gaps ? 'dey' : 'dex', 'bpl _sprstep', 'jmp _sprstep9',
      '@_sprstep2', `lda ${s},x`, 'and #%11110111', `sta ${s},x`, `and #${still}`, 'beq _sprstep1', 'jmp _sprstep3',
      '@_sprstep4', ...(gaps ? ['sty temp1'] : []), `ldy ${a},x`, `lda ${f},x`, 'clc', 'adc #1', 'cmp _animframes,y', 'bcc _sprstep5',
      `lda ${s},x`, 'and #2', 'beq _sprstep5', `lda ${s},x`, 'ora #%00001100', `sta ${s},x`, ...back, 'jmp _sprstep3',
      '@_sprstep5', `sta ${f},x`, 'clc', 'adc _animstart,y', 'tay', 'lda _animduration,y', 'sec', 'sbc #1', `sta ${t},x`,
      ...(framePalettes ? ['lda _framepal,y', 'cmp #8', 'bcs _sprstep6', `sta ${v('_sprp')},x`, '@_sprstep6'] : []),
      ...back, 'jmp _sprstep3', '@_sprstep9']);
  };

  // The tables of the plotting: {name: [by animation or by frame, its values]}.
  const plotTables = (list, zone) => {
    const rows = list.map((a) => Math.ceil(a.height / zone));
    const modes = new Set(list.map((a) => a.format)).size > 1;
    return {tall: rows.some((n) => n > 1), modes, tables: [
      ['_animhi', 'animation', list.map((a) => `>${a.name}`)],
      ['_animwide', 'animation', list.map((a) => `${a.name}_width_twoscompliment`)],
      ...(modes ? [['_animmode', 'animation', list.map((a) => `(${a.name}_mode|%01000000)`)]] : []),
      ...(rows.some((n) => n > 1) ? [['_animrows', 'animation', rows.map((n) => String(n - 1))]] : []),
      ['_framelo', 'frame', list.flatMap((a, i) => Array.from({length: a.frames}, (_, n) => (n ? `<(${a.name}+${n * rows[i]}*${a.name}_width)` : `<${a.name}`)))],
    ]};
  };

  // Sprite X drawn at y A, with its copies: label's lines, which end at @_sprputz.
  const plotLines = (list) => {
    const zone = B.options.zoneHeight;
    const zones = 256 / zone;
    const shifts = Array(Math.log2(zone)).fill('lsr');
    const {tall, modes} = plotTables(list, zone);
    const dbl = B.options.doubleBuffer;
    const [index, copies, px, py, timer] = ['_spri', '_sprcz', '_plotx', '_ploty', '_sprtm'].map((name) => () => v(name));
    // (The display lists are written while the screen is not shown, or, double buffered, at any time: as in plotsprite, before each zone.)
    const wait = () => {
      const [label, done] = [B.newLabel('sprwait'), B.newLabel('sprwait')];
      const debug = (color) => (B.options.debugColor ? [`lda #${color}`, 'sta BACKGRND'] : []);
      return [...(dbl ? ['lda doublebufferstate', `bne ${done}`] : []), ...debug('$41'), `@${label}`, 'lda visibleover', `bne ${label}`,
        `@${done}`, ...debug('0')];
    };
    // (Zone X's list and its end in Y; to `full` when zone protection is on and it has no room left.)
    const room = (full) => (B.options.zoneProtection ? ['cpy #DLLASTOBJ', `beq ${full}`] : []);
    const point = (full) => ['lda DLPOINTL,x', ...(dbl ? ['clc', 'adc doublebufferdloffset'] : []), 'sta dlpnt', 'lda DLPOINTH,x',
      ...(dbl ? ['adc #0'] : []), 'sta dlpnt+1', 'ldy dlend,x', ...room(full)];
    // (under: the sprite's lines in the zone under the one it starts in. The carry is clear there: a zone's lines come off.)
    const entry = (low, under) => [`lda ${low}`, 'sta (dlpnt),y', 'iny', 'lda temp6', 'sta (dlpnt),y', 'iny', 'lda temp2',
      ...(under ? [`sbc #${zone - 1}`] : []), 'sta (dlpnt),y', 'iny', 'lda temp3', 'sta (dlpnt),y', 'iny', 'lda temp4', 'sta (dlpnt),y', 'iny'];
    // (The graphics of the next zone's lines: the width on, which temp3 has as 32 less it.)
    const next = ['dec temp8', 'lda temp3', 'ora #$E0', 'eor #$FF', 'sec', 'adc temp9', 'sta temp9'];
    const lines = ['sta temp5', `ldy ${v('_spra')},x`, `and #${zone - 1}`, 'ora _animhi,y', 'sta temp2',
      `lda ${v('_sprp')},x`, 'asl', 'asl', 'asl', 'asl', 'asl', 'ora _animwide,y', 'sta temp3',
      ...(modes ? ['lda _animmode,y', 'sta temp6'] : []), ...(tall ? ['lda _animrows,y', 'sta temp7'] : []),
      `lda ${v('_sprf')},x`, 'clc', 'adc _animstart,y', 'tay', 'lda _framelo,y', 'sta temp1',
      ...(B.spriteSize ? [`lda ${v('_sprz')},x`, `sta ${copies()}`] : []), `lda ${v('_sprx')},x`, 'sta temp4',
      // (A sprite showing ROM noise is drawn by _sprnoise: b7800/sprite-effects.js.)
      ...(B.spriteSize ? ['@_sprput'] : []),
      ...(B.spriteNoise ? [`ldx ${index()}`, `lda ${v('_sprs')},x`, 'and #64', 'beq _sprput1', 'lda temp4', `sta ${px()}`, 'lda temp5', `sta ${py()}`,
        `lda ${v('_sprp')},x`, `sta ${timer()}`, 'jsr ._sprnoise', `lda ${py()}`, 'sta temp5', 'jmp _sprputx', '@_sprput1'] : []),
      ...wait(), ...(tall ? ['lda temp7', 'bne _sprtall'] : []),
      'lda temp5', ...shifts, 'tax', 'cpx #WZONECOUNT', 'bcs _sprput3',
      ...point('_sprput2'), ...entry('temp1'), 'sty dlend,x',
      '@_sprput2', 'lda temp5', `and #${zone - 1}`, 'beq _sprputx', 'inx', 'cpx #WZONECOUNT', 'bcs _sprputx',
      '@_sprput4', ...point('_sprputx'), ...entry('temp1', true), 'sty dlend,x', 'jmp _sprputx',
      // (A sprite that starts less than a zone above the top: only its lines in the first zone.)
      '@_sprput3', `cpx #${zones - 1}`, 'bne _sprputx', 'lda temp5', `and #${zone - 1}`, 'beq _sprputx', 'ldx #0', 'clc', 'jmp _sprput4',
      // A sprite taller than a zone, temp7 + 1 zones of lines: each zone it covers in turn (X, past the last one around to the first again).
      ...(tall ? ['@_sprtall', 'sta temp8', 'lda temp1', 'sta temp9', 'lda temp5', ...shifts, 'tax', 'lda temp5', `and #${zone - 1}`,
        'beq _sprtall5',
        'cpx #WZONECOUNT', 'bcs _sprtall1', ...point('_sprtall1'), ...entry('temp9'), 'sty dlend,x',
        '@_sprtall1', 'inx', `cpx #${zones}`, 'bcc _sprtall2', 'ldx #0',
        '@_sprtall2', 'cpx #WZONECOUNT', 'bcs _sprtall4', ...wait(), ...point('_sprtall4'), ...entry('temp9', true),
        'lda temp8', 'beq _sprtall3', ...next, ...room('_sprtall6'), ...entry('temp9'),
        '@_sprtall6', 'sty dlend,x', 'jmp _sprtall1',
        '@_sprtall3', 'sty dlend,x', 'jmp _sprputx',
        '@_sprtall4', 'lda temp8', 'beq _sprputx', ...next, 'jmp _sprtall1',
        '@_sprtall5', 'cpx #WZONECOUNT', 'bcs _sprtall7', ...wait(), ...point('_sprtall7'), ...entry('temp9'), 'sty dlend,x',
        '@_sprtall7', 'lda temp8', 'beq _sprputx', ...next, 'inx', `cpx #${zones}`, 'bcc _sprtall5', 'ldx #0', 'jmp _sprtall5'] : []),
      '@_sprputx',
      // (Its copies, the 2600's player size: the second and the third copy so many color clocks on; bit 7 once the second is drawn.)
      ...(B.spriteSize ? [`ldy ${copies()}`, 'beq _sprputz', 'bmi _sprput5', 'lda _sprcopy2,y', 'beq _sprputz', `ldx ${index()}`, 'clc',
        `adc ${v('_sprx')},x`, 'sta temp4', 'tya', 'ora #$80', `sta ${copies()}`, 'jmp _sprput',
        '@_sprput5', 'tya', 'and #$7F', 'tay', 'lda #0', `sta ${copies()}`, 'lda _sprcopy3,y', 'beq _sprputz', `ldx ${index()}`, 'clc',
        `adc ${v('_sprx')},x`, 'sta temp4', 'jmp _sprput'] : []),
      '@_sprputz'];
    // (The mode is set once for all the sprites when it is the same for each: see spriteDrawLines.)
    return {lines, mode: modes ? [] : [`lda #(${list[0].name}_mode|%01000000)`, 'sta temp6']};
  };

  // The shown sprites drawn, in the draw order when there is one, else the highest number first: {lines, subroutines, tables (asm lines), byAnimation
  // and byFrame (how many tables of each)}. With a title Player card the plotting is the routine _sprone, which the card's players use too
  // (b7800/titlescreen.js): sprite X at y A.
  B.spriteDrawLines = function({list, count, listed, gaps, ordered}) {
    const index = v('_spri');
    const {lines, mode} = plotLines(list);
    const shared = this.titleLoopBit() && this.titlePlayers;
    const {tables} = plotTables(list, this.options.zoneHeight);
    const [order, place] = [ordered ? v('_spro') : null, gaps && !ordered ? v('_sprk') : null];
    const start = ordered ? ['lda #0', `sta ${order}`, '@_sprloop', `ldx ${order}`, `lda ${v('_sprord')},x`, 'and #$3F', 'tax'] :
      gaps ? [`ldx #${listed - 1}`, '@_sprloop', `stx ${place}`, 'lda _sprlist,x', 'tax'] : [`ldx #${count - 1}`, '@_sprloop'];
    const next = ordered ? [`inc ${order}`, `lda ${order}`, `cmp #${listed}`, 'bcc _sprloop'] :
      [`ldx ${place || index}`, 'dex', 'bpl _sprloop'];
    return {
      lines: asm([...(shared ? [] : mode), ...start, `stx ${index}`, `lda ${v('_sprs')},x`, 'lsr', 'bcc _sprnext', `lda ${v('_spry')},x`,
        // (In the area that scrolls a line at a time, as many lines lower as the view is into its top row, so it stays where it is on the
        // screen: see b7800/background.js.)
        ...(this.fineScrollUsed() ? [`cmp ${v('_bgfyt')}`, 'bcc _sprfy', `cmp ${v('_bgfyb')}`, 'bcs _sprfy', `adc ${v('_bgfys')}`, '@_sprfy'] : []),
        ...(shared ? ['jsr _sprone'] : lines), '@_sprnext', ...next]),
      subroutines: shared ? asm(['@_sprone', `stx ${index}`, ...(mode.length ? ['pha', ...mode, 'pla'] : []), ...lines, 'rts']) : [],
      tables: ['asm', ...tables.flatMap(([name, , values]) => [`@${name}`,
        // (Four on a line: 7800basic cuts a line of more than about 200 characters.)
        ...Array.from({length: Math.ceil(values.length / 4)}, (_, i) => `.byte ${values.slice(i * 4, i * 4 + 4).join(',')}`)]), 'end'],
      byAnimation: tables.filter(([, by]) => by === 'animation').length,
      byFrame: tables.filter(([, by]) => by === 'frame').length,
    };
  };

  // _sprhit: whether sprites _sprw and _sprv collide (the hit bit, see the collision blocks): both shown, and their boxes overlap. Each box is
  // the frame's (_framewid, _framehgt, by the frame's place in the tables, as _animduration); a gap is the difference of the two places
  // taken as 0 to 255, so a box past the other's start by less than its size overlaps it. A gap that the widest (or tallest) box of the
  // game does not reach across, either way, is no collision, without a look at the two boxes. (_sprw and _sprv are left as they are.)
  B.spriteHitLines = function(list, hit) {
    const {byte, mask} = bitOf(hit);
    const [w, o, s, x, y, a, f] = ['_sprw', '_sprv', '_sprs', '_sprx', '_spry', '_spra', '_sprf'].map(v);
    const far = (sizes) => {
      const most = Math.max(1, ...sizes);
      return most > 128 ? [] : ['clc', `adc #${most - 1}`, `cmp #${2 * most - 1}`, 'bcs _sprhit4'];
    };
    // (A: the gap from the first sprite to the second; _sprhit0: the same from the second to the first.)
    return ['@_sprhit', ...asm([`lda ${byte}`, `and #${255 - mask}`, `sta ${byte}`, `ldx ${w}`, `ldy ${o}`, `lda ${s},x`, `and ${s},y`, 'lsr',
      'bcc _sprhit4',
      `lda ${x},y`, 'sec', `sbc ${x},x`, 'sta temp1', ...far(list.flatMap((item) => item.boxWidths)),
      `lda ${y},y`, 'sec', `sbc ${y},x`, 'sta temp2', ...far(list.flatMap((item) => item.boxHeights)),
      // (The places of their frames: the first's in Y, the second's in X.)
      `ldy ${a},x`, 'lda _animstart,y', 'clc', `adc ${f},x`, 'sta temp3', `ldx ${o}`, `ldy ${a},x`, 'lda _animstart,y', 'clc', `adc ${f},x`, 'tax',
      'ldy temp3',
      'lda temp1', 'cmp _framewid,y', 'bcc _sprhit1', 'lda #0', 'sec', 'sbc temp1', 'cmp _framewid,x', 'bcs _sprhit4',
      '@_sprhit1', 'lda temp2', 'cmp _framehgt,y', 'bcc _sprhit2', 'lda #0', 'sec', 'sbc temp2', 'cmp _framehgt,x', 'bcs _sprhit4',
      '@_sprhit2', `lda ${byte}`, `ora #${mask}`, `sta ${byte}`, '@_sprhit4']), 'return', ''];
  };
};
