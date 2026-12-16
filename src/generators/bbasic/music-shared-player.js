'use strict';

// The shared player of the music (see musicSharedGroup in generators/bbasic/music.js).
import {NO_ENVELOPE_SENTINEL, envelopeFlatOn} from './soundfx';
import {chipNoteRegister} from './dpcplus-audio';
import {chunk} from 'lodash';
import {ENVELOPE_CHANGE_SENTINEL, INSTRUMENT_CHANGE_SENTINEL, LOOP_SENTINEL, NOWATCH_MARKER, PAGE_BREAK_SENTINEL, REST_FLAG,
  TUNED_PACKED_FLAG, VOLUME_MARKER_BASE, WATCH_FLAG, musicArpBasePhaseVarName, musicArpCounterVarName, musicArpLengthTableName,
  musicArpStartTableName, musicArpTokenTableName, musicChannelActiveBit, musicDataTableName, musicIndexVarName,
  musicInstrumentArpIntervalTableName, musicInstrumentArpSpeedTableName, musicInstrumentPitchTableName, musicInstrumentTableName,
  musicInstrumentVolumeTableName, musicInstrumentWatchTableName, musicJustStoppedBit, musicJustStoppedSongVarName, musicLastAudcVarName,
  musicLoopBit, musicPausedBit, musicPlayingBit, musicPosVarName, musicSpreadAt, musicStartVarName, musicTimerVarName} from './music-format';

// The shared player's fields (each a byte for each channel of the group, side by side): the index in the page, the frames left, the instrument,
// the page/position/repeats byte, where the note started and the sound effect's frames (for the resume after a sound effect), the arpeggio's
// two bytes, the envelope's countdown and shape. Only the ones the music needs, and each only for the channels from the first to the last that
// need it (need: the map of the channels that do; see musicSharedFieldRange): the player reaches a channel outside them never (it tests X).
export const musicSharedFields = (music) => {
  const group = music.shared.channels;
  const any = (map) => group.some((channel) => (map || {})[channel]);
  const tag = (need) => (field) => ({...field, need});
  const L = music.shared.layout;
  return [
    {key: 'index', name: musicIndexVarName, text: (c) => `channel ${c}'s position within its current pattern`},
    {key: 'timer', name: musicTimerVarName, text: (c) => `channel ${c}'s frames-left-on-current-note countdown`},
    ...(music.instrumentBytes.length ? [{key: 'instrument', name: musicLastAudcVarName, text: (c) => `channel ${c}'s instrument line`}] : []),
    ...(L.packed ? [{key: 'pos', name: musicPosVarName, text: (c) => `channel ${c}'s page, position in its list and repeats left, packed`}] :
      L.counterShift !== null || L.lenShift !== null ? [tag(Object.fromEntries(group.map((channel) => [channel, !!((music.channelHasArpeggio || {})[channel] ||
        (music.channelHasSoundEffectDuration || {})[channel])])))({key: 'pos', name: musicPosVarName,
        text: (c) => `channel ${c}'s arpeggio countdown and the length of the note being played, packed`})] : []),
    ...(any(music.channelHasSoundEffectDuration) ? [
      ...(L.lenShift === null ? [{key: 'start', name: musicStartVarName, text: (c) => `channel ${c}'s where the note being played starts in its data`}] : []),
      {key: 'duration', name: (c) => `channnel${c}duration`, text: (c) => `frames left before AUDV${c} auto-silences`},
    ].map(tag(music.channelHasSoundEffectDuration)) : []),
    ...(any(music.channelHasArpeggio) ? [
      {key: 'arpBasePhase', name: musicArpBasePhaseVarName, text: (c) => `channel ${c}'s arpeggio: base pitch and step, packed`},
      ...(L.counterShift === null ? [{key: 'arpCounter', name: musicArpCounterVarName, text: (c) => `channel ${c}'s arpeggio: frame countdown`}] : []),
    ].map(tag(music.channelHasArpeggio)) : []),
    ...(any(music.channelHasEnvelope) ? [
      {key: 'envelopeStage', name: (c) => `envelopeStage${c}`, text: (c) => `channel ${c}'s attack+decay frame countdown`},
      ...(envelopeFlatOn() ? [] : [{key: 'envelopeConfig', name: (c) => `envelopeConfig${c}`, text: (c) => `number of the volume shape channel ${c} plays (255 for none)`}]),
    ].map(tag(music.channelHasEnvelope)) : []),
    // (The chip's: what its sound registers of the channel become, see generators/bbasic/dpcplus-audio.js.)
    ...(music.shared.chip ? [
      {key: 'audc', name: (c) => `dpcAudc${c}`, text: (c) => `channel ${c} waveform (AUDC)`},
      {key: 'audv', name: (c) => `dpcAudv${c}`, text: (c) => `channel ${c} volume (AUDV)`},
    ] : []),
  ];
};
// The places in the group (slots) a field has bytes for: from the first channel that needs it to the last (all of the group without need).
export const musicSharedFieldRange = (music, field) => {
  const group = music.shared.channels;
  const slots = group.map((channel, slot) => (!field.need || field.need[channel] ? slot : -1)).filter((slot) => slot !== -1);
  return {lo: Math.min(...slots), hi: Math.max(...slots)};
};

// The shared player (see musicSharedGroup): one copy of the code for every channel of the group, the channel's place in the group in X
// (on standard the TIA's channels 0 and 1, so X is also the register's: sta AUDV0,x). Its variables are the block of musicSharedFields
// (lda field,x). The song data is read through a pointer (in temp1 and temp2) taken from the tables of the pages' addresses; each
// channel's lists are rows of shared tables (where they start for each song, each entry's page and repeats, the lengths). It does what
// the code of each channel does (music-channel-player.js), in assembly, as the batari Basic statements would change X.
// The context is the one of generateMusicChecks in generators/bbasic/music.js. Returns {body: the code for each frame, subroutine: the
// player and its tables}.
export const buildSharedPlayer = ({Blockly, music, resolveVar, flagsVar, allChannels, multiSong, singleSong, multiSeq, songIndexVar,
  notePlayedInstruments, notePlayedFlags}) => {
  const group = music.shared.channels;
  const n = group.length;
  const L = music.shared.layout;
  const fields = musicSharedFields(music);
  const range = Object.fromEntries(fields.map((f) => [f.key, musicSharedFieldRange(music, f)]));
  const field = Object.fromEntries(fields.map((f) => [f.key, `${resolveVar(f.name(group[range[f.key].lo]))}${range[f.key].lo ? `-${range[f.key].lo}` : ''}`]));
  // (Lines that go to the target when X is not in the field's range: a channel with no bytes of it. known: the slots X can be there
  // (all, unless a test before it left some out): none when they all have bytes of the field, a jump when none has.)
  const allSlots = group.map((_, slot) => slot);
  const inRange = (key, slot) => slot >= range[key].lo && slot <= range[key].hi;
  const outside = (key, target, known = allSlots) => {
    const inside = known.filter((slot) => inRange(key, slot));
    if (inside.length === known.length) return [];
    if (!inside.length) return [`jmp ${target}`];
    return [...(known.some((slot) => slot < range[key].lo) ? [`cpx #${range[key].lo}`, `bcc ${target}`] : []),
      ...(known.some((slot) => slot > range[key].hi) ? [`cpx #${range[key].hi + 1}`, `bcs ${target}`] : [])];
  };
  let gates = 0;
  const gateLabel = () => `_musg_g${gates++}`;
  const anyOf = (map) => group.some((channel) => (map || {})[channel]);
  const instruments = !!field.instrument;
  const sfx = !!field.duration;
  const arp = !!field.arpBasePhase;
  // Where the arpeggio's countdown is (4 bits) and the length of the note being played (2 bits): their byte and shift.
  const counterAt = arp ? (L.counterShift !== null ? {at: field.pos, shift: L.counterShift, mask: ((1 << L.counterBits) - 1) << L.counterShift} :
    {at: field.arpCounter, shift: 0, mask: 15}) : null;
  const lenAt = sfx && L.lenShift !== null ? {at: field.pos, shift: L.lenShift} : null;
  const shiftUp = (count) => Array(count).fill('asl');
  const env = !!field.envelopeStage;
  const hasTuned = instruments && anyOf(music.channelHasTunedNotes);
  const hasFixed = instruments && anyOf(music.channelHasFixedNotes);
  const volumeMarkers = instruments && anyOf(music.channelHasVolumeMarkers);
  const packedVolumes = instruments && anyOf(music.channelHasPackedVolumes);
  const volumeOverrides = volumeMarkers || packedVolumes;
  const markers = instruments || env;
  const pages = L.pageBits > 0;
  const bitMask = (bit) => 1 << bit;
  // (The active bits of the channels outside the group.)
  const othersActive = allChannels.filter((channel) => !group.includes(channel))
      .reduce((mask, channel) => mask | bitMask(musicChannelActiveBit(channel)), 0);
  const label = (name) => `_musg_${name}`;
  const asm = (...lines) => lines.flat().map((line) => (/^_/.test(line) ? line : `       ${line}`));
  const setFlag = (varName, bit) => [`lda ${resolveVar(varName)}`, `ora #${bitMask(bit)}`, `sta ${resolveVar(varName)}`];
  const sfxSkip = (target, known = allSlots) => {
    if (!sfx || !known.some((slot) => inRange('duration', slot))) return [];
    const past = gateLabel();
    const test = outside('duration', past, known);
    return [...test, `lda ${field.duration},x`, `bne ${target}`, ...(test.length ? [past] : [])];
  };
  // Where the notes go: the TIA's registers (X the channel's), or the chip's: its waveform and volume bytes (fields of the block) and
  // its NOTE registers, from the group's first voice.
  const chip = !!music.shared.chip;
  const reg = chip ? {audc: `${field.audc},x`, audv: `${field.audv},x`, audf: `${chipNoteRegister(group[0])},x`} :
    {audc: 'AUDC0,x', audv: 'AUDV0,x', audf: 'AUDF0,x'};
  // Y = this channel's row of the song's tables (the song's index times the channels of the group, plus X).
  const songTimesGroup = n === 3 ? [`lda ${songIndexVar}`, 'asl', 'clc', `adc ${songIndexVar}`] : [`lda ${songIndexVar}`, ...Array(Math.log2(n)).fill('asl')];
  const songSlotLines = multiSong ? [...songTimesGroup, 'stx temp2', 'clc', 'adc temp2', 'tay'] : [];
  const slotReg = multiSong ? 'y' : 'x';
  // (The arpeggio's countdown refilled from the speed, the low 4 bits of A: shifted up to its place, the range above them masked off
  // unless the shift pushes it out.)
  // (The speed fits the countdown's bits, see musicSharedGroup; the range above them is pushed out by a shift of 4 or more.)
  const speedToCounter = () => [...(counterAt && counterAt.shift >= 4 ? [] : ['and #15']), ...shiftUp(counterAt ? counterAt.shift : 0)];
  const sfxChannels = group.filter((channel) => (music.channelHasSoundEffectDuration || {})[channel]);
  const durationField = fields.find((f) => f.key === 'duration');
  // "Spread pattern changes over frames" (Options tab, see musicSpreadBits): bit 0 of the family is set when a channel goes to its next
  // pattern (listend), and cleared each frame before the channels; a later channel whose note ends in a frame that has it set waits a
  // frame (its frames left put back to 1, its bit of the family set), and the note it reads the next frame is a frame shorter, so it
  // keeps time with the others (when that note is 1 frame long, the next one is).
  const spread = !!music.spread;
  const spreadVar = spread ? resolveVar(musicSpreadAt(music, 0).varName) : null;
  const spreadMask = (bit) => 1 << musicSpreadAt(music, bit).bit;
  const fetchSlot = (slot, timer, next) => {
    if (!spread || slot === 0 || slot > music.spreadSlots) return [`ldx #${slot}`, `jsr ${label('fetch')}`];
    const owes = spreadMask(slot);
    // (Waits only when a pattern changed and it did not wait the frame before: a second wait would be a frame its bit cannot make up.)
    return [
      `lda ${spreadVar}`, `and #${spreadMask(0) | owes}`, `cmp #${spreadMask(0)}`, `bne ${label(`go${slot}`)}`,
      `inc ${timer}`,
      `lda ${spreadVar}`, `ora #${owes}`, `sta ${spreadVar}`,
      `jmp ${next}`,
      label(`go${slot}`),
      `ldx #${slot}`, `jsr ${label('fetch')}`,
      `lda ${spreadVar}`, `and #${owes}`, `beq ${next}`,
      `lda ${timer}`, 'cmp #2', `bcc ${next}`,
      `dec ${timer}`,
      `lda ${spreadVar}`, `and #${255 ^ owes}`, `sta ${spreadVar}`,
    ];
  };

  const driver = [
    ' asm',
    // (Each frame a channel plays: the frames left counted down, and at 0 the next note; otherwise the arpeggio's countdown, when the
    // channel has an instrument with one, and at 0 its step. A few bytes for each channel: cheaper each frame than a loop over them.
    // Before them, the frame a sound effect ends on a channel that plays: its note back, see resume.)
    ...asm(
        ...sfxChannels.flatMap((channel) => {
          const skip = label(`rskip${group.indexOf(channel)}`);
          return [
            `lda ${resolveVar(durationField.name(channel))}`,
            'cmp #1',
            `bne ${skip}`,
            `lda ${field.timer}+${group.indexOf(channel)}`,
            `beq ${skip}`,
            `ldx #${group.indexOf(channel)}`,
            `jsr ${label('resume')}`,
            skip,
          ];
        }),
        `lda ${flagsVar}`,
        `and #${bitMask(musicPausedBit)}`,
        // (With the spread the channels' code can be further than a branch reaches.)
        ...(spread ? [`beq ${label('play')}`, `jmp ${label('done')}`, label('play'),
          `lda ${spreadVar}`, `and #${255 ^ spreadMask(0)}`, `sta ${spreadVar}`] : [`bne ${label('done')}`]),
        ...group.flatMap((channel, slot) => {
          const next = label(`next${slot}`);
          const channelArp = arp && (music.channelHasArpeggio || {})[channel];
          // (A sound effect on this channel holds the arpeggio: X is the slot, known here.)
          const inDuration = sfx && slot >= range.duration.lo && slot <= range.duration.hi;
          // (Not playing: its frames left are 0, see musicStopTimerLine.)
          const timer = `${field.timer}+${slot}`;
          return [
            `lda ${timer}`,
            `beq ${next}`,
            `dec ${timer}`,
            ...(channelArp ? [
              `bne ${label(`step${slot}`)}`,
              ...fetchSlot(slot, timer, next),
              `jmp ${next}`,
              label(`step${slot}`),
              `ldx #${slot}`,
              `ldy ${field.instrument},x`,
              `lda ${musicInstrumentArpSpeedTableName()},y`,
              `beq ${next}`,
              ...(inDuration ? [`lda ${field.duration},x`, `bne ${next}`] : []),
              `lda ${counterAt.at},x`, 'sec', `sbc #${1 << counterAt.shift}`, `sta ${counterAt.at},x`,
              `and #${counterAt.mask}`,
              `bne ${next}`,
              `jsr ${label('arp')}`,
            ] : [
              `bne ${next}`,
              ...fetchSlot(slot, timer, next),
            ]),
            next,
          ];
        }),
        label('done'),
    ),
    'end',
  ];

  // The byte at the index (A) of this channel's page and the one after it into temp1 and temp2. The page's address (from the tables)
  // is the pointer in temp5 and temp6, kept for the reads after it of the same note (_musg_readp: the markers, a volume marker; the
  // decode sets temp5, the pitch, only after its last read).
  const read = asm(
      label('read'),
      'pha',
      ...(pages ? [`lda ${field.pos},x`, `and #${L.pageMask}`, 'clc', `adc ${label('pgbase')},x`] : [`lda ${label('pgbase')},x`]),
      'tay',
      `lda ${label('pglo')},y`,
      'sta temp5',
      `lda ${label('pghi')},y`,
      'sta temp6',
      'pla',
      label('readp'),
      'tay',
      'iny',
      'lda (temp5),y',
      'sta temp2',
      'dey',
      'lda (temp5),y',
      'sta temp1',
      'rts',
      // The bytes at the channel's index, and the markers before a note applied (an instrument, an envelope). (Each read ends with
      // temp1 in A, and Y the index; so do the markers.)
      label('peek'),
      `lda ${field.index},x`,
      label('peeka'),
      `jsr ${label('read')}`,
      ...(markers ? [`cmp #${ENVELOPE_CHANGE_SENTINEL}`, `bcs ${label('markers')}`] : []),
      'rts',
  );
  const flatEnvelopes = envelopeFlatOn();
  const markerCode = !markers ? [] : asm(
      label('markers'),
      ...(instruments ? [
        `cmp #${INSTRUMENT_CHANGE_SENTINEL}`,
        `bne ${label('mkenv')}`,
        ...(arp ? (() => {
          const past = gateLabel();
          return [...outside('arpBasePhase', past),
            'ldy temp2', `lda ${musicInstrumentArpIntervalTableName()},y`,
            `ldy ${field.instrument},x`, `cmp ${musicInstrumentArpIntervalTableName()},y`, `beq ${past}`,
            `lda ${field.arpBasePhase},x`, 'ora #$E0', `sta ${field.arpBasePhase},x`,
            past];
        })() : []),
        'lda temp2',
        `sta ${field.instrument},x`,
        'tay',
        ...sfxSkip(label('mknext')),
        `lda ${musicInstrumentTableName()},y`,
        `sta ${reg.audc}`,
        `jmp ${label('mknext')}`,
        label('mkenv'),
      ] : []),
      ...(env ? [
        `cmp #${ENVELOPE_CHANGE_SENTINEL}`,
        `bne ${label('mkdone')}`,
        'lda temp2',
        `cmp #${NO_ENVELOPE_SENTINEL}`,
        `bne ${label('mkenvon')}`,
        ...(flatEnvelopes ? [] : [`sta ${field.envelopeConfig},x`]),
        'lda #0',
        `sta ${field.envelopeStage},x`,
        `jmp ${label('mknext')}`,
        label('mkenvon'),
        'tay',
        'lda _envelopeAdLen,y',
        `sta ${field.envelopeStage},x`,
        ...(flatEnvelopes ? [] : ['tya', `sta ${field.envelopeConfig},x`]),
      ] : [`jmp ${label('mkdone')}`]),
      // (The next two bytes, read here instead of through readp: about 16 cycles less a marker, a few bytes more. As readp, temp1 in A and
      // Y the index.)
      label('mknext'),
      `lda ${field.index},x`,
      'clc',
      'adc #2',
      `sta ${field.index},x`,
      'tay',
      'iny',
      'lda (temp5),y',
      'sta temp2',
      'dey',
      'lda (temp5),y',
      'sta temp1',
      `jmp ${label('markers')}`,
      label('mkdone'),
      'rts',
  );

  // The chip events of the group's channels (see chipFinishedSetLines below), at the end of an entry's plays.
  const eventFlags = Blockly.BBasic.musicEventFlags || {general: null, pairs: new Map(), byChipId: new Map(), notePlayed: new Map()};
  const occurrences = [
    ...[...eventFlags.pairs.values()].map((pair) => ({channel: pair.primaryChannel, varName: pair.varName, bit: pair.bit,
      songIndex: pair.songIndex, seqIndex: pair.seqIndex})),
    ...[...eventFlags.byChipId.values()].flatMap((entry) => entry.occurrences.map((occurrence) => ({channel: occurrence.primaryChannel,
      varName: entry.varName, bit: entry.bit, songIndex: occurrence.songIndex, seqIndex: occurrence.seqIndex}))),
  ].filter((occurrence) => group.includes(occurrence.channel));
  const eventLines = !multiSeq ? [] : [
    ...(eventFlags.general ? setFlag(eventFlags.general.varName, eventFlags.general.bit) : []),
    ...occurrences.flatMap((occurrence, i) => [
      `cpx #${group.indexOf(occurrence.channel)}`,
      `bne ${label(`ev${i}`)}`,
      ...(multiSong ? [`lda ${songIndexVar}`, `cmp #${occurrence.songIndex}`, `bne ${label(`ev${i}`)}`] : []),
      `lda ${field.pos},x`,
      `and #${L.seqMask}`,
      `cmp #${occurrence.seqIndex << L.seqShift}`,
      `bne ${label(`ev${i}`)}`,
      ...setFlag(occurrence.varName, occurrence.bit),
      label(`ev${i}`),
    ]),
  ];
  // The end of the channel's list (or of its single pattern) without the song looping: silent (unless a sound effect holds the channel),
  // not active, and once no channel is, the song is over.
  const justStoppedSongLines = multiSong && music.usesFilteredSongStopped ?
    [`lda ${songIndexVar}`, `sta ${resolveVar(musicJustStoppedSongVarName())}`] : [];
  const endLines = [
    label('end'),
    ...sfxSkip(label('endsup')),
    'lda #0',
    `sta ${reg.audv}`,
    label('endsup'),
    ...(othersActive ? [`lda ${flagsVar}`, `and #${othersActive}`, ...group.map((_, slot) => `ora ${field.timer}+${slot}`)] :
      [`lda ${field.timer}`, ...group.slice(1).map((_, slot) => `ora ${field.timer}+${slot + 1}`)]),
    `bne ${label('enddone')}`,
    `lda ${flagsVar}`,
    `and #${255 & ~bitMask(musicPlayingBit)}`,
    `ora #${bitMask(musicJustStoppedBit)}`,
    `sta ${flagsVar}`,
    ...justStoppedSongLines,
    label('enddone'),
    'rts',
  ];
  const fetchHead = asm(
      label('fetch'),
      `jsr ${label('peek')}`,
      ...(pages ? [
        `cmp #${PAGE_BREAK_SENTINEL}`,
        `bne ${label('notpb')}`,
        `inc ${field.pos},x`,
        'lda #0',
        `sta ${field.index},x`,
        `jsr ${label('peeka')}`,
        label('notpb'),
      ] : []),
      `cmp #${LOOP_SENTINEL}`,
      `bne ${label('fdecode')}`,
      `jmp ${label('listend')}`,
      label('fdecode'),
  );
  const fetch = asm(
      label('listend'),
      ...(spread ? [`lda ${spreadVar}`, `ora #${spreadMask(0)}`, `sta ${spreadVar}`] : []),
      ...(multiSeq ? [
        ...(L.repBits ? [
          `lda ${field.pos},x`,
          `and #${L.repMask}`,
          `beq ${label('advance')}`,
          `lda ${field.pos},x`,
          'sec',
          `sbc #${1 << L.repShift}`,
          `sta ${field.pos},x`,
          ...(pages ? [`jsr ${label('setpage')}`] : []),
          `jmp ${label('restart')}`,
          label('advance'),
        ] : []),
        ...eventLines,
        `lda ${field.pos},x`,
        'clc',
        `adc #${1 << L.seqShift}`,
        `sta ${field.pos},x`,
        ...(songSlotLines.length ? [...songSlotLines, `lda ${field.pos},x`] : []),
        `and #${L.seqMask}`,
        `cmp ${label('seqlen')},${slotReg}`,
        `bne ${label('continue')}`,
        `lda ${flagsVar}`,
        `and #${bitMask(musicLoopBit)}`,
        `bne ${label('wrap')}`,
        `jmp ${label('end')}`,
        label('wrap'),
        `lda ${field.pos},x`,
        `and #${255 & ~L.seqMask}`,
        `sta ${field.pos},x`,
        // (The next entry's page and repeats, from one lookup of the entry.)
        label('continue'),
        ...(pages || L.repBits ? [
          `jsr ${label('entry')}`,
          `lda ${field.pos},x`,
          `and #${255 & ~(L.pageMask | L.repMask)}`,
          ...(pages ? [`ora ${label('seqpg')},y`] : []),
          ...(L.repBits ? [`ora ${label('seqrep')},y`] : []),
          `sta ${field.pos},x`,
        ] : []),
      ] : [
        `lda ${flagsVar}`,
        `and #${bitMask(musicLoopBit)}`,
        `bne ${label('loopreset')}`,
        `jmp ${label('end')}`,
        label('loopreset'),
        ...(pages ? [`lda ${field.pos},x`, `and #${255 & ~L.pageMask}`, `ora ${label('start')},x`, `sta ${field.pos},x`] : []),
      ]),
      label('restart'),
      'lda #0',
      `sta ${field.index},x`,
      `jsr ${label('peeka')}`,
      `jmp ${label('decode')}`,
  );
  // Y = this channel's entry of its list in the song's tables; the entry's page, and its repeats left (shifted up as in the byte).
  const listCode = !(multiSeq && (pages || L.repBits)) ? [] : asm(
      label('entry'),
      ...songSlotLines,
      `lda ${label('seqbase')},${slotReg}`,
      'sta temp2',
      `lda ${field.pos},x`,
      `and #${L.seqMask}`,
      ...Array(L.seqShift).fill('lsr'),
      'clc',
      'adc temp2',
      'tay',
      'rts',
      ...(pages ? [
        label('setpage'),
        `jsr ${label('entry')}`,
        `lda ${field.pos},x`,
        `and #${255 & ~L.pageMask}`,
        `ora ${label('seqpg')},y`,
        `sta ${field.pos},x`,
        'rts',
      ] : []),
  );
  // The watch of the notes of the instruments the project watches (a flag of the first byte of the note).
  const watchChecks = [...notePlayedInstruments.entries()]
      .filter(([id]) => group.some((channel) => (music.notePlayedChannelsById.get(id) || new Set()).has(Number(channel))))
      .map(([id, index]) => ({target: notePlayedFlags.get(id), index}))
      .filter(({target}) => target);
  // (On the TIA the note's flag says it is watched; on the chip every note is, unless a marker before it said it is not: bit 7 of
  // temp4, see chipDecode.)
  const hasNoWatch = chip && instruments && anyOf(music.channelHasNoWatchMarkers);
  const watchLines = !(instruments && music.hasWatch && watchChecks.length) ? [] : [
    ...(chip ? (hasNoWatch ? ['lda temp4', `bmi ${label('nowatch')}`] : []) : ['lda temp3', `and #${WATCH_FLAG}`, `beq ${label('nowatch')}`]),
    `ldy ${field.instrument},x`,
    `lda ${musicInstrumentWatchTableName()},y`,
    ...watchChecks.flatMap(({target, index}, i) => [
      `cmp #${index * 16}`,
      `bne ${label(`w${i}`)}`,
      ...(i < watchChecks.length - 1 ? ['pha', ...setFlag(target.varName, target.bit), 'pla'] : setFlag(target.varName, target.bit)),
      label(`w${i}`),
    ]),
    label('nowatch'),
  ];
  const volumeLoad = volumeOverrides ? ['lda temp4'] : [`ldy ${field.instrument},x`, `lda ${musicInstrumentVolumeTableName()},y`];
  // A note: the volume and the pitch (the first pitch of an arpeggio: its base note and interval kept, the phase started again unless it
  // is the note it already plays), unless a sound effect holds the channel.
  // (The note's start from the stack: its length, the position less it, into the length's bits, for the channels with a sound effect.)
  const lenLines = () => {
    if (!lenAt) return [];
    const past = gateLabel();
    return ['pla', ...outside('duration', past), 'eor #255', 'sec', `adc ${field.index},x`, ...shiftUp(lenAt.shift), 'sta temp1',
      `lda ${lenAt.at},x`, `and #${255 & ~(3 << lenAt.shift)}`, 'ora temp1', `sta ${lenAt.at},x`, past];
  };
  const arpSlots = arp ? allSlots.filter((slot) => inRange('arpBasePhase', slot)) : [];
  const noteCode = !instruments ? [] : [
    label('note'),
    ...lenLines(),
    ...watchLines,
    ...sfxSkip(label('notesup')),
    ...volumeLoad,
    `sta ${reg.audv}`,
    ...(arp ? [
      label('notesup'),
      ...outside('arpBasePhase', label('plainnote')),
      `lda ${field.arpBasePhase},x`,
      'eor temp5',
      'and #31',
      `bne ${label('arpnew')}`,
      `lda ${field.arpBasePhase},x`,
      'cmp #$E0',
      `bcc ${label('samenote')}`,
      label('arpnew'),
      'lda temp5',
      'and #31',
      `sta ${field.arpBasePhase},x`,
      ...((skip) => (skip.length ? [...skip, `lda ${field.arpBasePhase},x`] : []))(sfxSkip(label('arpsup'), arpSlots)),
      `sta ${reg.audf}`,
      label('arpsup'),
      `ldy ${field.instrument},x`,
      `lda ${musicInstrumentArpSpeedTableName()},y`,
      ...speedToCounter(),
      'sta temp1',
      `lda ${counterAt ? counterAt.at : ''},x`,
      `and #${255 & ~(counterAt ? counterAt.mask : 15)}`,
      'ora temp1',
      `sta ${counterAt ? counterAt.at : ''},x`,
      label('samenote'),
      'rts',
      ...(outside('arpBasePhase', label('plainnote')).length ? [
        label('plainnote'),
        ...sfxSkip(label('plainsup'), allSlots.filter((slot) => !arpSlots.includes(slot))),
        'lda temp5',
        `sta ${reg.audf}`,
        label('plainsup'),
        'rts',
      ] : []),
    ] : [
      'lda temp5',
      `sta ${reg.audf}`,
      label('notesup'),
      'rts',
    ]),
  ];
  // A note of the chip (see the decode of each channel's code, the same): the markers before it (a volume, not watched), then a rest (the
  // first byte 0, the duration next), a hit (the duration, the pitch the instrument's) or a note with its pitch (the pitch, the
  // duration). temp4 is the volume, its bit 7 set when the note is not watched; temp3 the pitch.
  const chipMarkers = volumeMarkers || hasNoWatch;
  const chipDecode = asm(
      label('decode'),
      ...(volumeOverrides ? [`ldy ${field.instrument},x`, `lda ${musicInstrumentVolumeTableName()},y`, 'sta temp4'] :
        hasNoWatch ? ['lda #0', 'sta temp4'] : []),
      ...(chipMarkers ? [
        label('cmark'),
        'lda temp1', `cmp #${VOLUME_MARKER_BASE}`, `bcc ${label('cnomark')}`,
        ...(hasNoWatch ? [
          `cmp #${NOWATCH_MARKER}`, `bne ${label('cvol')}`,
          'lda temp4', 'ora #128', 'sta temp4',
          `jmp ${label('cnext')}`,
          label('cvol'),
        ] : []),
        'and #15', 'sta temp3', 'lda temp4', 'and #128', 'ora temp3', 'sta temp4',
        label('cnext'),
        `inc ${field.index},x`,
        `lda ${field.index},x`,
        `jsr ${label('readp')}`,
        `jmp ${label('cmark')}`,
        label('cnomark'),
      ] : []),
      'lda temp1',
      'sta temp3',
      `bne ${label('cnotrest')}`,
      `jmp ${label('crest')}`,
      label('cnotrest'),
      ...(hasFixed ? [
        `ldy ${field.instrument},x`, `lda ${musicInstrumentPitchTableName()},y`,
        'cmp #255', `beq ${label('ctuned')}`,
        'tay', 'lda temp3', `sta ${field.timer},x`, 'sty temp3',
        `inc ${field.index},x`,
        `jmp ${label('cnote')}`,
      ] : []),
      label('ctuned'),
      'lda temp2', `sta ${field.timer},x`,
      `inc ${field.index},x`,
      `inc ${field.index},x`,
      ...(instruments ? [
        label('cnote'),
        ...(volumeOverrides ? ['lda temp4', 'and #15'] : [`ldy ${field.instrument},x`, `lda ${musicInstrumentVolumeTableName()},y`]),
        `sta ${reg.audv}`,
        ...watchLines,
        'lda temp3',
        `sta ${reg.audf}`,
        'rts',
      ] : []),
      label('crest'),
      'lda temp2', `sta ${field.timer},x`,
      `inc ${field.index},x`,
      `inc ${field.index},x`,
      'lda #0',
      `sta ${reg.audv}`,
      'lda temp3',
      `sta ${reg.audf}`,
      'rts',
  );
  const decode = chip ? chipDecode : asm(
      label('decode'),
      ...(sfx && lenAt ? [`lda ${field.index},x`, 'pha'] : []),
      ...(sfx && !lenAt ? (() => {
        const past = gateLabel();
        const test = outside('start', past);
        return [...test, `lda ${field.index},x`, `sta ${field.start},x`, ...(test.length ? [past] : [])];
      })() : []),
      ...(volumeMarkers ? [
        'lda temp1', `cmp #${VOLUME_MARKER_BASE}`, `bcc ${label('novol')}`,
        'and #15', 'sta temp4',
        `inc ${field.index},x`,
        `lda ${field.index},x`,
        `jsr ${label('readp')}`,
        `jmp ${label('volset')}`,
        label('novol'),
      ] : []),
      ...(volumeOverrides ? [`ldy ${field.instrument},x`, `lda ${musicInstrumentVolumeTableName()},y`, 'sta temp4'] : []),
      ...(volumeMarkers ? [label('volset')] : []),
      'lda temp1',
      'sta temp3',
      ...(hasTuned ? [
        `bmi ${label('short')}`,
        `inc ${field.index},x`,
        `inc ${field.index},x`,
        ...(packedVolumes ? [
          'lda temp3', `and #${TUNED_PACKED_FLAG}`, `beq ${label('notpacked')}`,
          'lda temp2', 'lsr', 'lsr', 'lsr', 'lsr', 'sta temp4',
          'lda temp2', 'and #15', 'sta temp2',
          label('notpacked'),
        ] : []),
        'lda temp2', `sta ${field.timer},x`,
        'lda temp3', 'sta temp5',
        `jmp ${label('note')}`,
        label('short'),
      ] : []),
      'and #31', `beq ${label('blong')}`, `sta ${field.timer},x`,
      `inc ${field.index},x`,
      `jmp ${label('bdone')}`,
      label('blong'),
      'lda temp2', `sta ${field.timer},x`,
      `inc ${field.index},x`,
      `inc ${field.index},x`,
      label('bdone'),
      ...(hasFixed ? ['lda temp3', `and #${REST_FLAG}`, `beq ${label('fixed')}`] : []),
      label('rest'),
      ...lenLines(),
      ...sfxSkip(label('restsup')),
      'lda #0',
      `sta ${reg.audv}`,
      label('restsup'),
      'rts',
      ...(hasFixed ? [
        label('fixed'),
        `ldy ${field.instrument},x`, `lda ${musicInstrumentPitchTableName()},y`, 'sta temp5',
      ] : []),
      ...noteCode,
  );
  // The resume, the frame a sound effect on a channel of the group ends (see the driver; X the slot): the note being played back on the
  // channel, read from where it starts (the position less its length, or the start byte), as the decode reads it: the volume (the
  // instrument's, a volume marker's, or a packed one), and the pitch (the note's, or the instrument's for a hit); a rest silent.
  const resumeCode = !sfx ? [] : asm(
      label('resume'),
      // (The instrument's volume first: the read leaves Y the index, for the byte after a volume marker, and temp1 in A.)
      ...(instruments ? [`ldy ${field.instrument},x`, `lda ${musicInstrumentVolumeTableName()},y`, 'sta temp4'] : []),
      ...(lenAt ? [`lda ${lenAt.at},x`, ...Array(lenAt.shift).fill('lsr'), 'and #3', 'sta temp1', `lda ${field.index},x`, 'sec', 'sbc temp1'] :
        [`lda ${field.start},x`]),
      `jsr ${label('read')}`,
      ...(volumeMarkers ? [
        `cmp #${VOLUME_MARKER_BASE}`, `bcc ${label('rnovol')}`,
        'and #15', 'sta temp4',
        'tya', 'clc', 'adc #1', `jsr ${label('readp')}`,
        label('rnovol'),
        'lda temp1',
      ] : []),
      ...(hasTuned ? [`bpl ${label('rtuned')}`] : []),
      ...(hasFixed ? [
        `and #${REST_FLAG}`, `bne ${label('rrest')}`,
        `ldy ${field.instrument},x`, `lda ${musicInstrumentPitchTableName()},y`, 'sta temp5',
        `jmp ${label('rnote')}`,
      ] : [`jmp ${label('rrest')}`]),
      ...(hasTuned ? [
        label('rtuned'),
        'sta temp5',
        ...(packedVolumes ? [`and #${TUNED_PACKED_FLAG}`, `beq ${label('rnote')}`, 'lda temp2', 'lsr', 'lsr', 'lsr', 'lsr', 'sta temp4'] : []),
      ] : []),
      ...(instruments ? [
        label('rnote'),
        'lda temp4',
        `sta ${reg.audv}`,
        `ldy ${field.instrument},x`,
        `lda ${musicInstrumentTableName()},y`,
        `sta ${reg.audc}`,
        'lda temp5',
        `sta ${reg.audf}`,
        'rts',
      ] : []),
      label('rrest'),
      'lda #0',
      `sta ${reg.audv}`,
      `sta ${reg.audf}`,
      'rts',
  );
  // The arpeggio's step (each frame of a note): the next phase's pitch every speed frames (see arpTableLines below, the same).
  const arpCode = !arp ? [] : asm(
      // (A frame with frames of the note left and an arpeggio speed: see the driver. Its early ends go to the rts before it: the
      // step is too long for a branch to its end once the PXE kernel's rewrite has made its lines longer, see pxe-legalize.js.)
      label('arpret'),
      'rts',
      // (Y the instrument, the countdown at 0: its bits are 0, so the speed is or-ed in.)
      label('arp'),
      `lda ${musicInstrumentArpSpeedTableName()},y`, ...speedToCounter(), `ora ${counterAt.at},x`, `sta ${counterAt.at},x`,
      // (Step 7: an instrument with another interval came, the next note starts the arpeggio again; until then it waits: the step
      // moved on from 7 carries.)
      `lda ${field.arpBasePhase},x`, 'clc', 'adc #32', `bcs ${label('arpret')}`, `sta ${field.arpBasePhase},x`,
      'lsr', 'lsr', 'lsr', 'lsr', 'lsr', 'sta temp1',
      // (The range, clamped in the table, see instrumentSetOf.)
      `lda ${musicInstrumentArpSpeedTableName()},y`, 'lsr', 'lsr', 'lsr', 'lsr', 'tay',
      'lda temp1',
      `cmp ${musicArpLengthTableName()},y`,
      `bcc ${label('arpphase')}`,
      `lda ${field.arpBasePhase},x`, 'and #31', `sta ${field.arpBasePhase},x`,
      'lda #0',
      label('arpphase'),
      'clc',
      `adc ${musicArpStartTableName()},y`,
      'tay',
      `lda ${musicArpTokenTableName()},y`,
      'sta temp2',
      `lda ${field.arpBasePhase},x`, 'and #31', 'sta temp1',
      'lsr temp2',
      `bcc ${label('arpbase')}`,
      // (The interval is in the top 3 bits: rotated down to the bottom.)
      `ldy ${field.instrument},x`, `lda ${musicInstrumentArpIntervalTableName()},y`, 'asl', 'rol', 'rol', 'rol', 'sta temp3',
      'lda temp1', 'sec', 'sbc temp3', 'sta temp1',
      label('arpbase'),
      'lsr temp2',
      `bcc ${label('arpnotup')}`,
      'lsr temp1',
      label('arpnotup'),
      'lsr temp2',
      `bcc ${label('arpnotdown')}`,
      'lda temp1', 'asl', 'and #31', 'sta temp1',
      label('arpnotdown'),
      'lda temp1',
      `sta ${reg.audf}`,
      'rts',
  );

  // The tables: each channel's active bit, where its pages start in the tables of the pages' addresses and those addresses, and with a
  // song of more than one entry the lists: where each channel's starts for each song, each entry's page and repeats left (shifted up as
  // in the byte), each list's length (shifted up as the position is), or the page a channel's single pattern starts at.
  // (8 values a line: batari Basic cuts a long line in two.)
  const byteRow = (name, values) => [name, ...chunk(values, 8).map((row) => ` .byte ${row.join(', ')}`)];
  const pageBase = [];
  const pageAddresses = [];
  group.forEach((channel) => {
    pageBase.push(pageAddresses.length);
    music.channelPages[channel].forEach((_, page) => pageAddresses.push(musicDataTableName(channel, page)));
  });
  const seqBase = [];
  const seqPages = [];
  const seqRepeats = [];
  const seqLengths = [];
  music.songs.forEach((song) => group.forEach((channel) => {
    seqBase.push(seqPages.length);
    const length = song.sequenceLengths[channel] ?? song.sequenceLength;
    const nibble = Number(channel) % 2 ? 4 : 0;
    const packedRepeats = (Number(channel) >= 2 && song.sequenceRepeatPackedB) || song.sequenceRepeatPacked;
    for (let i = 0; i < length; i++) {
      seqPages.push(song.sequenceStartPage[channel][i] ?? 0);
      seqRepeats.push(((packedRepeats[i] >> nibble) & 15) << L.repShift);
    }
    seqLengths.push(length << L.seqShift);
  }));
  const tables = [
    ' asm',
    ...byteRow(label('pgbase'), pageBase),
    ...byteRow(label('pglo'), pageAddresses.map((name) => `<${name}`)),
    ...byteRow(label('pghi'), pageAddresses.map((name) => `>${name}`)),
    ...(multiSeq ? [
      ...(pages || L.repBits ? byteRow(label('seqbase'), seqBase) : []),
      ...(pages ? byteRow(label('seqpg'), seqPages) : []),
      ...(L.repBits ? byteRow(label('seqrep'), seqRepeats) : []),
      ...byteRow(label('seqlen'), seqLengths),
    ] : pages ? byteRow(label('start'), group.map((channel) => singleSong.channelStartPage[channel] || 0)) : []),
    'end',
  ];
  return {
    body: driver.join('\n'),
    subroutine: [' asm', ...read, ...markerCode, ...fetch, ...asm(endLines),
      ...listCode, ...fetchHead, ...decode, ...arpCode, ...resumeCode, 'end', ...tables].join('\n'),
  };
};
