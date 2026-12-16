'use strict';

// The code that plays each channel of the music by itself, in batari Basic (see generateMusicChecks in generators/bbasic/music.js;
// the channels of the shared player, music-shared-player.js, have only their resume after a sound effect here).
import {NO_ENVELOPE_SENTINEL, envelopeFlatOn, volumeLimitAsm} from './soundfx';
import {ARPEGGIO_PHASE_SEQUENCES, ENVELOPE_CHANGE_SENTINEL, INSTRUMENT_CHANGE_SENTINEL, LOOP_SENTINEL, NOWATCH_MARKER, PAGE_BREAK_SENTINEL,
  REST_FLAG, SHORT_FORM_FLAG, TUNED_PACKED_FLAG, VOLUME_MARKER_BASE, WATCH_FLAG, musicArpBaseIntervalVarName, musicArpCounterPhaseVarName,
  musicArpLengthTableName, musicArpStartTableName, musicArpTokenTableName, musicChannelActiveBit, musicCombinedSeqRepeatTableName,
  musicCombinedSeqTableName, musicDataTableName, musicIndexVarName, musicInstrumentArpIntervalTableName, musicInstrumentArpSpeedTableName,
  musicInstrumentPitchTableName, musicInstrumentTableName, musicInstrumentVolumeTableName, musicJustStoppedSongVarName,
  musicLastAudcVarName, musicPageVarName, musicPausedBit, musicPosVarName, musicSeqLenTableName, musicSeqPosVarName,
  musicSeqRepeatTableName, musicSeqRepeatVarName, musicSeqTableName, musicSongSeqOffsetTableName, musicStartVarName, musicTimerVarName,
  repeatTableB} from './music-format';

// For each channel: {body: its code for each frame, subroutine: its subroutines and data (or null)}. The context is the one of
// generateMusicChecks.
export const buildChannelPlayers = ({allChannels, Blockly, music, resolveVar, resolveRW, flagsVar, playingBit, loopBit, justStoppedBit,
  activeBitByChannel, multiSong, singleSong, multiSeq, seqLenExpr, songIndexVar, notePlayedSetLinesForChannel, isChipChannel,
  pageDispatchLabel, subroutineReturn, tableLookupAsm, buildPageDispatchSubroutine, pagedReadLines}) => allChannels.map((channel) => {
  const pages = music.channelPages[channel];
  const tables = pages.map((_, page) => musicDataTableName(channel, page));
  // A channel the shared player plays (see music-shared-player.js): only its resume after a sound effect is here, reading through the
  // shared player's read (X its place in the group).
  const sharedSlot = music.shared ? music.shared.channels.indexOf(channel) : -1;
  const resumeRead = () => (sharedSlot !== -1 ? [' asm', `       ldx #${sharedSlot}`, '       lda temp1', '       jsr _musg_read', 'end'] :
    pagedReadLines(tables, pageVar, 'temp1', channel));
  const multiPage = tables.length > 1;
  // Only reserved/used at all when there's actually more than one page
  // to dispatch across - a channel whose distinct patterns all
  // combine into a single page has nothing for pageVar to ever
  // meaningfully hold (pagedReadLines skips the whole page-dispatch
  // chain whenever tables.length is 1, so its value is never read back
  // either way) or DISPATCH on, even once the song has more than one
  // sequence position - confirmed directly as a real, pure waste in an
  // earlier version of this: that case still reserved a whole dev var
  // AND wrote to it on every pattern transition, for a value nothing
  // downstream ever consulted. Dev vars are a hard-capped, only
  // 25-of-them, project-wide resource, so this alone is worth a whole
  // var for any single-page-per-channel song with more than one
  // sequence position (a common case).
  // pageVar/indexVar/lastAudcVar hold the READ-side symbol (used
  // everywhere below except the handful of assignment-target sites,
  // which use the matching ...Write variable instead) - routed through
  // Superchip's read/write pool (see reserveMusicDevVars' comment on
  // why these three specifically are safe for it).
  // A packed channel (see musicPosLayout) keeps its page, list position and repeats left in one byte (posVar): the page in the low bits
  // (a page break adds 1), the position above it (an advance adds 1 << seqShift; a table is read by the position shifted down into
  // temp2), the repeats left above that.
  const layout = music.posLayout[channel];
  const posVar = layout.packed ? resolveVar(musicPosVarName(channel)) : null;
  const keepOut = (mask) => 255 & ~mask;
  const pagePair = multiPage && !posVar ? resolveRW(musicPageVarName(channel)) : null;
  const pageVar = pagePair ? pagePair.read : null;
  const pageVarWrite = pagePair ? pagePair.write : null;
  const seqPosVar = multiSeq && !posVar ? resolveVar(musicSeqPosVarName(channel)) : null;
  // The list position into temp2 (packed), the variable that holds it (not packed).
  const seqIndexLines = !posVar ? [] : [' asm', `       lda ${posVar}`, `       and #${layout.seqMask}`,
    ...Array(layout.seqShift).fill('       lsr'), '       sta temp2', 'end'];
  const seqIndexVar = posVar ? 'temp2' : seqPosVar;
  // The page from temp1 (packed), or a value straight to the page variable.
  const pageAssign = (expr) => (posVar ? ` temp1 = ${expr}` : ` ${pageVarWrite} = ${expr}`);
  const pageMerge = posVar ? [` ${posVar} = (${posVar} & ${keepOut(layout.pageMask)}) | temp1`] : [];
  // The page for the page dispatch to compare: temp2 (packed: the low bits of the byte), or the page variable.
  const dispatchPageLines = posVar && multiPage ? [` temp2 = ${posVar} & ${layout.pageMask}`] : [];
  const dispatchPageVar = posVar ? 'temp2' : pageVar;
  // Emitted right before seqPosVar's  advance below (the exact point
  // where seqPosVar still holds the position that just exhausted its
  // repeats) - see resolveMusicEventFlags'  comment for the full
  // bit-allocation scheme this reads from. The general ("any chip")
  // flag is set from every channel unconditionally; each specific pair
  // only from its  resolved primary channel, gated on songIndexVar
  // too once the project has more than one song (two different songs'
  // sequences can share the same numeric position, so seqPosVar
  // alone wouldn't disambiguate which one just finished) - the same
  // "if songIndexVar <> X then goto skip" dispatch style already used
  // elsewhere in this function, rather than an unverified-in-this-
  // codebase "&&" combined condition.
  const chipFinishedSetLines = multiSeq ? (() => {
    const flags = Blockly.BBasic.musicEventFlags ||
      {general: null, pairs: new Map(), byChipId: new Map(), notePlayed: new Map()};
    const lines = flags.general ?
      [` ${resolveVar(flags.general.varName)}{${flags.general.bit}} = 1`] : [];
    // Every (varName, bit, songIndex, seqIndex) occurrence THIS channel
    // needs to check - from both pairs (one specific song+chip watch)
    // and byChipId (one chip id watched across every song that has a
    // matching chip) - combined into one flat list so they can be
    // grouped by song below, rather than handled as two separate loops
    // the way this used to work.
    const occurrences = [
      ...[...flags.pairs.values()]
          .filter((pair) => pair.primaryChannel === channel)
          .map((pair) => ({varName: pair.varName, bit: pair.bit,
            songIndex: pair.songIndex, seqIndex: pair.seqIndex})),
      ...[...flags.byChipId.values()].flatMap((entry) =>
        entry.occurrences
            .filter((occurrence) => occurrence.primaryChannel === channel)
            .map((occurrence) => ({varName: entry.varName, bit: entry.bit,
              songIndex: occurrence.songIndex, seqIndex: occurrence.seqIndex}))),
    ];
    // (Packed: the position's bits into temp2 once, compared with each place shifted up as they are.)
    const setLine = ({varName, bit, seqIndex}) => (posVar ?
      ` if temp2 = ${seqIndex << layout.seqShift} then ${resolveVar(varName)}{${bit}} = 1` :
      ` if ${seqPosVar} = ${seqIndex} then ${resolveVar(varName)}{${bit}} = 1`);
    if (posVar && occurrences.length) lines.push(` temp2 = ${posVar} & ${layout.seqMask}`);
    if (!multiSong) {
      occurrences.forEach((occurrence) => lines.push(setLine(occurrence)));
      return lines;
    }
    // Grouped by songIndex - every occurrence targeting the SAME song
    // now shares ONE "if songIndexVar <> X then goto skip" guard,
    // instead of each occurrence re-checking songIndexVar entirely on
    // its (the original version of this) - a project with several
    // chip-finished watches on the same song used to pay for that same
    // songIndexVar check once per watch; grouping first means it only
    // pays for it once per DISTINCT song referenced. seqPosVar alone
    // still disambiguates within a song's  guard, same as before -
    // two different songs'  sequences can share the same numeric
    // position, which is exactly what the guard itself protects against.
    const bySong = new Map();
    occurrences.forEach((occurrence) => {
      if (!bySong.has(occurrence.songIndex)) bySong.set(occurrence.songIndex, []);
      bySong.get(occurrence.songIndex).push(occurrence);
    });
    [...bySong.entries()].forEach(([songIndex, songOccurrences]) => {
      const skipLabel = `_chipfin${channel}_song${songIndex}_skip`;
      lines.push(` if ${songIndexVar} <> ${songIndex} then goto ${skipLabel}`);
      songOccurrences.forEach((occurrence) => lines.push(setLine(occurrence)));
      lines.push(skipLabel);
    });
    return lines;
  })() : [];
  // Only reserved/used at all once the project actually has some
  // repeated pattern somewhere (see musicSeqRepeatVarName) - a project
  // with none generates none of the extra repeat-check code below,
  // identical output to before repeat groups existed. ONE shared var
  // for every channel - channel 0's  count lives in the low nibble,
  // channel 1's in the high nibble (see musicSeqRepeatVarName's
  // comment) - seqRepeatHigh picks which nibble THIS channel's
  // reads/writes below mask against.
  const seqRepeatVar = multiSeq && music.hasRepeats && !posVar ? resolveVar(musicSeqRepeatVarName(channel)) : null;
  // (Packed with repeats: they are the top bits of posVar.)
  const repeatsPacked = !!posVar && layout.repBits > 0;
  const seqRepeatHigh = channel === '1' || channel === '3';
  // (Channels 2 and 3 read the second repeat tables when there are any.)
  const repeatTable = (name) => (music.repeatTablesB && (channel === '2' || channel === '3') ? repeatTableB(name) : name);
  // The length of this channel's list: in a single song a number, with more songs the variable the song sets, or when the channels'
  // lists differ in length the entry of the song in this channel's table of lengths.
  const channelSeqLen = !multiSong ? `${singleSong.sequenceLengths[channel] ?? singleSong.sequenceLength}` :
    music.seqLenPerChannel ? 'temp2' : seqLenExpr;
  // Only channel 1's  high-nibble read (seqRepeatVar / 16) actually
  // needs division - channel 0's low-nibble read is a plain & mask.
  if (seqRepeatVar && seqRepeatHigh) Blockly.BBasic.usesDivMul = true;
  // Resets pageVar back to THIS sequence position's  start page -
  // used by both the advance branch below (a fresh position always
  // needs its  start page looked up) and the repeat-restart branch
  // (same position replayed from its  start again, see its
  // comment). seqPosVar hasn't moved in either case, so both read the
  // identical table row - but both branches can appear in the SAME
  // channel's output at once (a project can have both multi-page
  // patterns and repeats), so each call site needs its  labels
  // (tag distinguishes them) rather than sharing one fixed label set,
  // which would emit a duplicate DASM label whenever both are present.
  // A no-op array whenever pageVar doesn't even exist (every pattern on
  // this channel fits in a single page).
  // Prototype: music.combinedSeqTables replaces the whole per-song
  // if-chain below with a single indexed read into
  // musicCombinedSeqTableName's  table - see its  comment. temp1
  // is safe to reuse here (immediately consumed, same convention as
  // pagedReadLines/the repeat-count masking below).
  // (Packed: the position into temp2 first, the page worked out into temp1 and put in the low bits of posVar.)
  const buildPageResetLines = (tag) => (!multiPage ? [] : [...seqIndexLines, ...buildPageLookupLines(tag), ...pageMerge]);
  const buildPageLookupLines = (tag) => (music.combinedSeqTables ? [
    ` temp1 = ${musicSongSeqOffsetTableName()}[${songIndexVar}]`,
    ` temp1 = temp1 + ${seqIndexVar}`,
    pageAssign(`${musicCombinedSeqTableName(channel)}[temp1]`),
  ] : multiSong ? [
    ...music.songs.map((song, i) => {
      const isLast = i === music.songs.length - 1;
      const nextLabel = `_music${channel}_seqpage${tag}_song${song.songIndex}_next`;
      // A song with only one sequence position ever (totalSteps <= 1,
      // no groups beyond the first, no repeats - see resolveProjectMusic)
      // has a fixed, compile-time-known page for that position: the
      // same channelStartPage every one of its  sequenceStartPage
      // entries already resolves to (there's only ever the one entry).
      // No need for a whole dedicated data table (see
      // generateMusicDataTables'  matching skip) just to hold that
      // single already-known byte - a plain literal assignment costs
      // fewer bytes AND no indexed table read at runtime.
      const lookup = song.totalSteps > 1 ?
        pageAssign(`${musicSeqTableName(channel, song.songIndex)}[${seqIndexVar}]`) :
        pageAssign(`${song.channelStartPage[channel]}`);
      return isLast ? lookup : [
        ` if ${songIndexVar} <> ${song.songIndex} then goto ${nextLabel}`,
        lookup,
        ` goto _music${channel}_seqpage${tag}_done`,
        nextLabel,
      ].join('\n');
    }),
    `_music${channel}_seqpage${tag}_done`,
  ] : [pageAssign(`${musicSeqTableName(channel)}[${seqIndexVar}]`)]);
  const indexPair = resolveRW(musicIndexVarName(channel));
  const indexVar = indexPair.read;
  const indexVarWrite = indexPair.write;
  // The index moves on by 1 or 2: INC is 2 bytes and 5 cycles where the batari Basic addition is 7 bytes (not possible where the
  // read and write names differ, under Superchip RAM).
  const advanceIndex = (count) => (indexVar === indexVarWrite ?
    [' asm', ...Array(count).fill(`       inc ${indexVar}`), 'end'].join('\n') : `${indexVarWrite} = ${indexVar} + ${count}`);
  const timerVar = resolveVar(musicTimerVarName(channel));
  const activeBit = activeBitByChannel[channel];
  // Only meaningful once the project actually has some instrument to
  // track at all - see musicLastAudcVarName/reserveMusicDevVars'
  // matching gate.
  const lastAudcPair = music.instrumentBytes.length ? resolveRW(musicLastAudcVarName(channel)) : null;
  const lastAudcVar = lastAudcPair ? lastAudcPair.read : null;
  const lastAudcVarWrite = lastAudcPair ? lastAudcPair.write : null;
  // The index of the instrument line the notes use (what the last INSTRUMENT_CHANGE_SENTINEL marker said).
  const instrumentVar = lastAudcVar;
  const chip = isChipChannel(channel);
  const notePlayedSetLines = instrumentVar && music.hasWatch ? notePlayedSetLinesForChannel(channel, instrumentVar) : [];
  // The notes of a channel: those with their pitch stored, and the hits (see SHORT_FORM_FLAG).
  const hasTuned = !!(instrumentVar && music.channelHasTunedNotes && music.channelHasTunedNotes[channel]);
  const hasFixed = !!(instrumentVar && music.channelHasFixedNotes && music.channelHasFixedNotes[channel]);
  // A watched instrument's note of the chip is watched, unless a marker before it says it is not (temp5 is 0 for it, see the fetch).
  const hasNoWatch = chip && !!(instrumentVar && music.channelHasNoWatchMarkers && music.channelHasNoWatchMarkers[channel]);
  // Whether a note of this channel can have a volume other than its instrument's: its marker comes right before it.
  const volumeMarkers = !!(instrumentVar && music.channelHasVolumeMarkers && music.channelHasVolumeMarkers[channel]);
  const packedVolumes = !!(instrumentVar && music.channelHasPackedVolumes && music.channelHasPackedVolumes[channel]);
  // Any note with its volume said by itself: the volume goes through temp4 (the instrument's, or the one of the note).
  const volumeOverrides = volumeMarkers || packedVolumes;
  // The volume in the high nibble of temp2 into temp4 (and the low nibble of it left in temp2, for a duration byte).
  const unpackVolumeAsm = (keepLow) => [' asm', '       lda temp2', '       lsr', '       lsr', '       lsr', '       lsr', '       sta temp4',
    ...(keepLow ? ['       lda temp2', '       and #15', '       sta temp2'] : []), 'end'];

  // Only reserved/used for a channel with at least one arpeggiating note
  // (see musicChannelHasArpeggio) - all of these describe the CURRENTLY
  // PLAYING note (reset/recomputed at note-fetch time below), not the
  // song as a whole. The speed and range are the instrument's line of the speed table (read by instrumentVar when needed, see
  // the comment above musicArpCounterPhaseVarName).
  // arpBaseIntervalVar is base (0-31) | (interval << 5) - the
  // exact same layout the AUDF data byte itself uses, so it's stored
  // as-is straight from the fetched byte, no packing math needed.
  const hasArpeggio = music.channelHasArpeggio[channel];
  const hasEnvelope = music.channelHasEnvelope[channel];
  const arpCounterPhaseVar = hasArpeggio ? resolveVar(musicArpCounterPhaseVarName(channel)) : null;
  const arpBaseIntervalVar = hasArpeggio ? resolveVar(musicArpBaseIntervalVarName(channel)) : null;

  // Lets a sound effect sharing this channel (see soundfx.js's
  // soundfx_play/channnel0duration+channnel1duration) keep exclusive
  // hardware control of AUDC/AUDF/AUDV for its  full duration -
  // wraps a single register write so it's skipped whenever durationVar
  // is nonzero (a sound effect currently owns this channel), covering
  // both a note fetch happening mid-effect (buildInstrumentMarkerSubroutine's
  // AUDC write/audfRead/the fetch-time AUDV write below) AND this
  // channel simply falling silent at its  song/pattern end while an
  // effect is still playing (the "AUDV = 0" writes below) - either
  // would otherwise audibly cut the effect off early. Declared this
  // early (before audfRead, which is one of its first callers) rather
  // than down by the resume-check logic it's conceptually paired with,
  // purely because of JS's  temporal dead zone - a genuine ordering
  // bug in an earlier version of this had a caller reach it before
  // its  declaration ran. See generateSoundDurationChecks... rather,
  // see resumeCheck further below for the other half of this same
  // interleaving feature: once durationVar's effect actually ends,
  // that's what hands audio back to music (or correctly mutes it, via
  // its "!activeBit" branch, if this channel already fell silent
  // while suppressed) - so gating these writes here never needs its
  // separate mute-on-suppressed-silence handling.
  // channnel0duration/channnel1duration are only conditionally reserved
  // now (see generator.channelDurationUsed's  pre-scan in
  // generators/bbasic.js's init(), which includes "music exists at
  // all" as one of its  trigger conditions - so this is always
  // safely resolvable whenever this function itself runs at all).
  const durationVar = resolveVar(`channnel${channel}duration`);
  // Only actually wraps writes in a suppression check when THIS channel
  // has some "Play sound" block that could interleave with it (see
  // channelHasSoundEffectDuration's  comment in resolveProjectMusic)
  // - durationVar would otherwise permanently read 0 for this channel
  // (nothing on it ever writes to it), making the check itself a
  // guaranteed-always-false no-op paid on every wrapped write for
  // nothing. The dev var itself still exists either way (reserved
  // whenever music exists at all, regardless of per-channel use), so
  // this only skips the wasted runtime branch, not anything that would
  // leave durationVar unresolved.
  const hasSoundEffectDuration = music.channelHasSoundEffectDuration[channel];
  // The note's volume (in temp1, which it leaves as it is) written to the channel: held to the loudest volume a "Set max sound
  // volume" block allows when the project has one.
  const volumeWrite = (tag) => !Blockly.BBasic.soundMaxVolumeUsed ? ` AUDV${channel} = temp1` : [
    ' asm', '       lda temp1',
    ...volumeLimitAsm(Blockly.BBasic.nameDB_.getName('soundVolumeCut', Blockly.Names.DEVELOPER_VARIABLE_TYPE),
        `_musicvol${channel}_${tag}`),
    `       stx AUDV${channel}`, 'end',
  ].join('\n');
  const suppressibleWrite = (tag, line) => !hasSoundEffectDuration ? [line] : [
    ` if ${durationVar} <> 0 then goto _musicsup${channel}_${tag}_skip`,
    line,
    `_musicsup${channel}_${tag}_skip`,
  ];

  // Envelope (the old single-stage Fade's full ADSR successor) is live
  // and user-facing on both the SoundFX tab AND Music-tab instruments
  // now. Unlike the old single-stage Fade attempt at this (removed
  // rather than left dead-but-reachable, since it grew per-channel
  // dispatch code enough to overflow bank 1's  hard ceiling on a
  // large project), this reuses the EXISTING SFX envelope dispatch
  // (generateEnvelopeChecks in soundfx.js) almost entirely as-is - the
  // Attack/Decay countdown is already channel-neutral there, and
  // Release only needed one small per-channel addition (a "pick
  // whichever remaining-frames source is authoritative right now"
  // read, gated per-channel so an SFX-only project pays nothing extra -
  // see generateEnvelopeChecks'  comment). The real per-channel cost
  // paid here, in the relocatable (non-bank-1) engine, is
  // buildEnvelopeMarkerSubroutine below - a fixed-size subroutine per
  // envelope-using channel, not one that grows with however many
  // configs or notes exist, same shape as buildInstrumentMarkerSubroutine
  // right above it. Per-channel gated the same way arpeggio already is,
  // so a project that never uses envelope on Music instruments pays
  // nothing extra for this at all.
  // AUDC is no longer part of the regular per-note record at all (see
  // eventsToPages'  comment) - it's applied here instead, whenever an
  // INSTRUMENT_CHANGE_SENTINEL marker (see that same comment) is
  // encountered. This is a genuine SUBROUTINE (gosub/return), not
  // inlined at each of the 3 places that peek a fresh byte (the initial
  // peek, the page-break re-peek, and the loop/sequence-advance
  // re-peek - see pageBreakCheck and the multiSeq/single-loop branches
  // below) - each of those just adds one "gosub" call right after its
  // existing peek, with NO other change needed, since this
  // subroutine's  contract is simple: given temp1 already holding a
  // freshly-peeked byte, silently consume and apply as many
  // back-to-back instrument-change markers as are actually there (only
  // ever one in practice, but looping costs nothing extra to also
  // handle the case correctly), and return with temp1 holding
  // whatever real, non-marker byte follows (a note's  AUDV, or
  // PAGE_BREAK_SENTINEL, or LOOP_SENTINEL) - exactly what every caller
  // already expects right after its  peek.
  const instrumentMarkerLabel = `_music${channel}_skipinstr`;
  const skipInstrumentMarkers = [];
  const buildInstrumentMarkerSubroutine = () => !lastAudcVar ? null : [
    instrumentMarkerLabel,
    ` if temp1 <> ${INSTRUMENT_CHANGE_SENTINEL} then goto ${instrumentMarkerLabel}_done`,
    ` ${advanceIndex(1)}`,
    ...pagedReadLines(tables, pageVar, indexVar, channel),
    ` ${advanceIndex(1)}`,
    // The marker holds the index of the instrument line: what the notes after it have in common (the sound type, the volume, the
    // watch, the arpeggio) is read by that index when they are played (see the note lines below). The sound type goes to AUDC
    // here, once for all of them (the arpeggio's speed and range are read from its line when needed).
    ` ${lastAudcVarWrite} = temp1`,
    ` temp1 = ${musicInstrumentTableName()}[temp1]`,
    ...suppressibleWrite('audc', ` AUDC${channel} = temp1`),
    ...pagedReadLines(tables, pageVar, indexVar, channel),
    ` goto ${instrumentMarkerLabel}`,
    `${instrumentMarkerLabel}_done`,
    ...subroutineReturn(instrumentMarkerLabel),
  ].join('\n');

  // Applies an ENVELOPE_CHANGE_SENTINEL marker (see eventsToPages'
  // comment) - same subroutine shape as buildInstrumentMarkerSubroutine
  // just above (peek-compare-consume-loop-return), gosub'd from the
  // same 3 byte-repeek sites via skipEnvelopeMarkers below. Unlike an
  // instrument change, this marker's  selector can change even when
  // the CURRENT instrument doesn't (it also depends on this note's
  // peak volume - see eventsToPages), so it's checked at every note
  // fetch rather than only on an actual instrument change. Shares its
  // channel-packed nibble (envelopeConfig) and per-channel
  // attack+decay countdown (envelopeStage{channel}) with the Sound
  // Effects side (see soundfx_play/generateEnvelopeChecks in
  // soundfx.js) - a channel only ever plays an SFX or a music note at a
  // time (see suppressibleWrite above), so there's no conflict reusing
  // them. envelopeStage{channel} can't just be set to a literal
  // attack+decay length the way soundfx_play does (it already has
  // attack/decay in scope at compile time) - this only knows the
  // marker's  runtime INDEX, so it looks its attack+decay length
  // back up from the shared _envelopeAdLen table instead - generated as
  // part of THIS engine's  relocatable payload (see
  // generateMusicDataTables above), not alongside the bank-1-fixed
  // _envelopeAd{n}/_envelopeRel{n} tables in soundfx.js, specifically so
  // it always travels to whatever bank musicEngine itself gets
  // relocated to (see resumeRead's  comment above on why a
  // musicEngine-read table can never be bank-1-fixed).
  // envelopeConfig itself is NOT a developer-var-pool name (unlike
  // envelopeStage{channel} below) - it's a real named bB variable,
  // dimmed directly onto var47 (see generateEnvelopeDims in
  // soundfx.js), so it's referenced by its  literal name here, the
  // same way soundfx_play's  generator already does, rather than
  // through resolveVar/nameDB_ (which is only for the reserved-letter
  // pool).
  // The number of the shape the channel plays is a separate variable (255 for no envelope), like the countdown.
  const flatEnvelopes = envelopeFlatOn();
  const envelopeConfigVar = hasEnvelope && !flatEnvelopes ? resolveVar(`envelopeConfig${channel}`) : null;
  const envelopeStageVar = hasEnvelope ? resolveVar(`envelopeStage${channel}`) : null;
  const envelopeMarkerLabel = `_music${channel}_skipenv`;
  // The markers after a byte just read, at each place that reads one: called only when the byte is a marker (most are not, and a call and its
  // return cost about 12 cycles). With both kinds of marker one test (both are 252 or more, as are the page break and the loop, which the
  // subroutines leave alone) calls _music<n>_markers, which calls the one the byte is; each subroutine tests the byte again, as it loops over
  // markers that follow each other. (skipInstrumentMarkers is empty: this has both.)
  const markersLabel = `_music${channel}_markers`;
  const skipEnvelopeMarkers = lastAudcVar && hasEnvelope ? [` if temp1 >= ${ENVELOPE_CHANGE_SENTINEL} then gosub ${markersLabel}`] :
    lastAudcVar ? [` if temp1 = ${INSTRUMENT_CHANGE_SENTINEL} then gosub ${instrumentMarkerLabel}`] :
      hasEnvelope ? [` if temp1 = ${ENVELOPE_CHANGE_SENTINEL} then gosub ${envelopeMarkerLabel}`] : [];
  const buildMarkersSubroutine = () => (!lastAudcVar || !hasEnvelope ? null : [
    markersLabel,
    ` if temp1 = ${INSTRUMENT_CHANGE_SENTINEL} then gosub ${instrumentMarkerLabel}`,
    ` if temp1 = ${ENVELOPE_CHANGE_SENTINEL} then gosub ${envelopeMarkerLabel}`,
    ...subroutineReturn(markersLabel),
  ].join('\n'));
  const buildEnvelopeMarkerSubroutine = () => !hasEnvelope ? null : [
    envelopeMarkerLabel,
    ` if temp1 <> ${ENVELOPE_CHANGE_SENTINEL} then goto ${envelopeMarkerLabel}_done`,
    ` ${advanceIndex(1)}`,
    ...pagedReadLines(tables, pageVar, indexVar, channel),
    ` ${advanceIndex(1)}`,
    ` if temp1 <> ${NO_ENVELOPE_SENTINEL} then goto ${envelopeMarkerLabel}_on`,
    ...(flatEnvelopes ? [] : [` ${envelopeConfigVar} = ${NO_ENVELOPE_SENTINEL}`]),
    ` ${envelopeStageVar} = 0`,
    ` goto ${envelopeMarkerLabel}_applied`,
    `${envelopeMarkerLabel}_on`,
    ` ${envelopeStageVar} = _envelopeAdLen[temp1]`,
    ...(flatEnvelopes ? [] : [` ${envelopeConfigVar} = temp1`]),
    `${envelopeMarkerLabel}_applied`,
    ...pagedReadLines(tables, pageVar, indexVar, channel),
    ` goto ${envelopeMarkerLabel}`,
    `${envelopeMarkerLabel}_done`,
    ...subroutineReturn(envelopeMarkerLabel),
  ].join('\n');

  // AUDF hardware only reads the low 5 bits (0-31) - every derived value
  // in arpApply below is masked (& 31) or built from an already-masked
  // one, so a base near the top/bottom of that range wraps around
  // instead of producing an out-of-range value. AUDF is a frequency
  // DIVISOR, so alt is base MINUS the interval, not plus - matching the
  // identical convention in utils/music-playback.js's
  // arpeggioPitchVariants, so the ROM's arpeggio pitch direction matches
  // the Music tab's  preview.
  // The pitch of the note: in temp3 on the chip, in temp5 on the TIA (where temp3 has the first byte of the note, with its flags).
  const pitchVar = chip ? 'temp3' : 'temp5';
  // A rest: volume 0 and pitch 0 (a rest of the chip keeps the pitch it has).
  const restLines = [
    ...suppressibleWrite('audvrest', ` AUDV${channel} = 0`),
    ...suppressibleWrite('audfrest', ` AUDF${channel} = ${chip ? 'temp3' : '0'}`),
  ];
  // A note of an arpeggio instrument: the pitch with the interval (the same layout as the pitch byte of the arpeggio, so that
  // the check of whether this is the note it already plays can compare them), then a note that begins a new cycle (not one that
  // goes on after being cut by the duration limit) writes its pitch and starts the phase and the counter again.
  const arpeggioPitchLines = hasArpeggio ? [
    ` temp2 = ${arpBaseIntervalVar}`,
    ' temp1 = temp5 & 31',
    ...tableLookupAsm(musicInstrumentArpIntervalTableName(), instrumentVar, 'temp4'),
    ' temp1 = temp1 | temp4',
    ` ${arpBaseIntervalVar} = temp1`,
    ` if temp2 = ${arpBaseIntervalVar} then goto _music${channel}_arp_samenote`,
    ' temp1 = temp1 & 31',
    ...suppressibleWrite('audf', ` AUDF${channel} = temp1`),
    // Refilled from this note's speed (the low bits of the instrument's line of the speed table), not a bare 1:
    // a bare 1 counts down to the first flip in a single frame no matter the configured speed. A plain "= temp2" (not "|"/masked)
    // also resets the phase to 0 for free - temp2 is always 0-15, so the high (phase) nibble comes along zeroed.
    ...tableLookupAsm(musicInstrumentArpSpeedTableName(), instrumentVar, 'temp2'),
    ' temp2 = temp2 & 15',
    ` ${arpCounterPhaseVar} = temp2`,
    `_music${channel}_arp_samenote`,
  ] : [];
  // The watch of the notes of an instrument the project watches: on the TIA a flag of the first byte of the note (temp3), on the chip
  // every note unless a marker said otherwise (temp5). tag makes the labels of each copy different.
  const watchLines = (tag) => (!notePlayedSetLines.length ? [] : [
    ...(chip ? (hasNoWatch ? [` if temp5 = 0 then goto _music${channel}_nowatch${tag}`] : []) : [
      ` temp1 = temp3 & ${WATCH_FLAG}`,
      ` if temp1 = 0 then goto _music${channel}_nowatch${tag}`,
    ]),
    ...notePlayedSetLines,
    `_music${channel}_nowatch${tag}`,
  ]);
  // A note: the volume (temp4: the instrument's or the one the note says, or its line of the instrument tables), the pitch.
  const noteLines = !instrumentVar ? [] : [
    ...(volumeOverrides ? [' temp1 = temp4'] : tableLookupAsm(musicInstrumentVolumeTableName(), instrumentVar, 'temp1')),
    ...suppressibleWrite('audvfetch', volumeWrite('fetch')),
    ...(chip ? watchLines('') : []),
    ...(hasArpeggio ? arpeggioPitchLines : suppressibleWrite('audfnote', ` AUDF${channel} = ${pitchVar}`)),
  ];
  // The assembly of the TIA's note decode (below): its labels (assembly labels, reached only from its assembly), the index moved on, a read
  // of the byte at the index and the one after it into temp1 and temp2 (as pagedReadLines, through the page dispatch with more than one page).
  const asmLabel = (name) => `_mus${channel}a_${name}`;
  const asmAdvance = (count) => (indexVar === indexVarWrite ? Array(count).fill(`       inc ${indexVar}`) :
    [`       lda ${indexVar}`, '       clc', `       adc #${count}`, `       sta ${indexVarWrite}`]);
  const asmRead = () => (tables.length === 1 ?
    [`       ldx ${indexVar}`, `       lda ${tables[0]},x`, '       sta temp1', '       inx', `       lda ${tables[0]},x`, '       sta temp2'] :
    [`       lda ${indexVar}`, '       sta temp1', `       jsr .${pageDispatchLabel(channel)}`]);
  // A note on the TIA: the volume and the pitch written together, behind one test of whether a sound effect holds the channel, in assembly
  // (noteLines, with a test for each write, when the volume is held to a "Set max sound volume" limit or the channel plays arpeggios).
  const tiaNoteLines = !instrumentVar || chip ? [] : Blockly.BBasic.soundMaxVolumeUsed || hasArpeggio ? noteLines : [
    ' asm',
    ...(hasSoundEffectDuration ? [`       lda ${durationVar}`, `       bne ${asmLabel('notesup')}`] : []),
    ...(volumeOverrides ? ['       lda temp4'] : [`       ldx ${instrumentVar}`, `       lda ${musicInstrumentVolumeTableName()},x`]),
    `       sta AUDV${channel}`,
    '       lda temp5',
    `       sta AUDF${channel}`,
    ...(hasSoundEffectDuration ? [asmLabel('notesup')] : []),
    'end',
  ];
  // A rest on the TIA: the volume 0 (the pitch is not heard then, so it is left as it is).
  const tiaRestLines = chip ? [] : [
    ' asm',
    ...(hasSoundEffectDuration ? [`       lda ${durationVar}`, `       bne ${asmLabel('restsup')}`] : []),
    '       lda #0',
    `       sta AUDV${channel}`,
    ...(hasSoundEffectDuration ? [asmLabel('restsup')] : []),
    'end',
  ];
  // Where the note being played starts, for the resume of a sound effect.
  // (None for a channel of the shared player that keeps the length of the note instead, see musicSharedGroup.)
  // (The length of the note in the bits of the page/position/repeats byte instead: see musicSharedGroup, and the reservation.)
  const lenShiftOf = sharedSlot !== -1 ? music.shared.layout.lenShift : music.posLayout[channel].lenShift;
  const channelLenShift = hasSoundEffectDuration && lenShiftOf !== undefined && lenShiftOf !== null ? lenShiftOf : null;
  const startPair = hasSoundEffectDuration && channelLenShift === null ? resolveRW(musicStartVarName(channel)) : null;
  // (At the note and the rest: the start from the stack, the position less it into the length's bits.)
  const lenStoreLines = channelLenShift === null || sharedSlot !== -1 ? [] : [' asm', '       pla', '       eor #255', '       sec',
    `       adc ${indexVar}`, ...Array(channelLenShift).fill('       asl'), '       sta temp1',
    `       lda ${resolveVar(musicPosVarName(channel))}`, `       and #${255 & ~(3 << channelLenShift)}`, '       ora temp1',
    `       sta ${resolveVar(musicPosVarName(channel))}`, 'end'];
  // The volume of the instrument into temp4 (until the note says another), for the chip's decode (the TIA's has it in its assembly).
  const defaultVolumeLines = volumeOverrides ? tableLookupAsm(musicInstrumentVolumeTableName(), instrumentVar, 'temp4') : [];

  // None of B/A/UB/UA/DB/DA are kept in their  dev vars (see
  // arpBaseIntervalVar's  comment) - every one is derived fresh,
  // right here, only on the rare frame a flip actually lands on it: base
  // is always the packed var's low 5 bits; the "alt" (A/UA/DA) tokens
  // subtract the packed var's  interval (bits 5-7) from that; "U"
  // tokens then halve it (one octave up); "D" tokens double and mask
  // back to 5 bits (one octave down, AUDF hardware only reads 5 bits).
  const arpApply = hasArpeggio ? (() => {
    // The phase's pitch, from the tables of the phases (see the arpeggio tables in generateMusicDataTables: they travel with the player, so
    // they are in its bank wherever it goes): the range (temp2, past the last one taken as the last) gives where its phases start in
    // _musicArpTokens and how many there are; the new phase (temp1) starts again at 0 past the last (the counter's phase nibble with it);
    // the phase's token says whether the pitch is the base or the base minus the interval (bit 0), and one octave up (bit 1: halved) or
    // down (bit 2: doubled, 5 bits). One copy of about 60 bytes, in place of a case for each phase of each range (about 750).
    const arpLabel = (name) => `_music${channel}_arpt_${name}`;
    const arpTableLines = [
      ' asm',
      '       ldx temp2',
      `       cpx #${ARPEGGIO_PHASE_SEQUENCES.length}`,
      `       bcc ${arpLabel('range')}`,
      `       ldx #${ARPEGGIO_PHASE_SEQUENCES.length - 1}`,
      arpLabel('range'),
      '       lda temp1',
      `       cmp ${musicArpLengthTableName()},x`,
      `       bcc ${arpLabel('phase')}`,
      `       lda ${arpCounterPhaseVar}`,
      '       and #15',
      `       sta ${arpCounterPhaseVar}`,
      '       lda #0',
      arpLabel('phase'),
      '       clc',
      `       adc ${musicArpStartTableName()},x`,
      '       tax',
      `       lda ${musicArpTokenTableName()},x`,
      '       sta temp2',
      `       lda ${arpBaseIntervalVar}`,
      '       and #31',
      '       sta temp1',
      '       lsr temp2',
      `       bcc ${arpLabel('base')}`,
      `       lda ${arpBaseIntervalVar}`,
      '       lsr', '       lsr', '       lsr', '       lsr', '       lsr',
      '       sta temp3',
      '       lda temp1',
      '       sec',
      '       sbc temp3',
      '       sta temp1',
      arpLabel('base'),
      '       lsr temp2',
      `       bcc ${arpLabel('notup')}`,
      '       lsr temp1',
      arpLabel('notup'),
      '       lsr temp2',
      `       bcc ${arpLabel('notdown')}`,
      '       lda temp1',
      '       asl',
      '       and #31',
      '       sta temp1',
      arpLabel('notdown'),
      // (A sound effect on the channel skipped all of this above.)
      '       lda temp1',
      `       sta AUDF${channel}`,
      'end',
    ];
    return [
      // Suppressed (skipped entirely, counters included) for as long as
      // a sound effect sharing this channel owns its hardware output -
      // same reasoning as suppressibleWrite's other callers, just gating
      // the whole tick rather than one write, since there's nothing
      // useful to advance while this channel's  AUDF is off-limits
      // anyway. Omitted outright (see hasSoundEffectDuration/
      // suppressibleWrite's  identical gate above) when nothing on
      // this channel could ever actually set durationVar nonzero in the
      // first place - a raw check here, not routed through
      // suppressibleWrite itself, so it needed its  explicit gate to
      // stop paying for it too.
      // The counter and phase tick as assembly (about 55 bytes where the bB statements were about 110, with a multiply routine
      // call on each flip): temp3 is the speed and range byte, then temp1 the plain phase and temp2 the range for the dispatch below.
      ' asm',
      ...(hasSoundEffectDuration ? [
        `       lda ${durationVar}`,
        `       beq _music${channel}_arpa_dur`,
        `       jmp ._music${channel}_arp_skip`,
        `_music${channel}_arpa_dur`,
      ] : []),
      `       lda ${timerVar}`,
      `       bne _music${channel}_arpa_timer`,
      `       jmp ._music${channel}_arp_skip`,
      `_music${channel}_arpa_timer`,
      `       ldx ${instrumentVar}`,
      `       lda ${musicInstrumentArpSpeedTableName()},x`,
      '       sta temp3',
      `       bne _music${channel}_arpa_speed`,
      `       jmp ._music${channel}_arp_skip`,
      `_music${channel}_arpa_speed`,
      `       dec ${arpCounterPhaseVar}`,
      `       lda ${arpCounterPhaseVar}`,
      '       and #15',
      `       beq _music${channel}_arpa_flip`,
      `       jmp ._music${channel}_arp_skip`,
      `_music${channel}_arpa_flip`,
      '       lda temp3',
      '       and #15',
      '       sta temp2',
      `       lda ${arpCounterPhaseVar}`,
      '       clc',
      '       adc #16',
      '       ora temp2',
      `       sta ${arpCounterPhaseVar}`,
      '       lsr',
      '       lsr',
      '       lsr',
      '       lsr',
      '       sta temp1',
      '       lda temp3',
      '       lsr',
      '       lsr',
      '       lsr',
      '       lsr',
      '       sta temp2',
      'end',
      ...arpTableLines,
      `_music${channel}_arp_skip`,
    ];
  })() : [];

  // A page-break (see eventsToPages) only ever shows up where a new
  // record's AUDV byte would be - the peek right here, before deciding
  // whether this frame's event is a loop or a real note. Advances to
  // the next page's table and re-peeks from its start before falling
  // through to the usual loop-sentinel check below.
  const pageBreakCheck = multiPage ? [
    ` if temp1 <> ${PAGE_BREAK_SENTINEL} then goto _music${channel}_notpagebreak`,
    posVar ? ` ${posVar} = ${posVar} + 1` : ` ${pageVarWrite} = ${pageVar} + 1`,
    ` ${indexVarWrite} = 0`,
    ...pagedReadLines(tables, pageVar, indexVar, channel),
    ...skipInstrumentMarkers,
    ...skipEnvelopeMarkers,
    `_music${channel}_notpagebreak`,
  ] : [];

  // Once every OTHER channel has also gone inactive, this is the last
  // one finishing - only then does the song as a whole actually stop
  // (clearing the shared playing bit and setting justStopped).
  // Otherwise some other channel is still playing, so only this
  // channel's  audio mutes.
  const otherChannels = allChannels.filter((other) => other !== channel);
  // Snapshots which song this was (see musicJustStoppedSongVarName's
  // comment) right alongside justStoppedBit itself, only once a "by id"/
  // "by number" song-stopped watch actually exists to read it back -
  // multiSong-gated the same way songIndexVar itself is (a single-song
  // project has nothing for this to ever distinguish).
  const justStoppedSongSet = multiSong && music.usesFilteredSongStopped ?
    [` ${resolveVar(musicJustStoppedSongVarName())} = ${songIndexVar}`] : [];
  const finishCheck = [
    ...otherChannels.map((other) =>
      ` if ${activeBitByChannel[other]} then goto _music${channel}_skip`),
    ` ${playingBit} = 0`,
    ` ${justStoppedBit} = 1`,
    ...justStoppedSongSet,
  ];

  // Plain bB two-line check, not a hand-optimized "inline"-d .asm gate
  // file - an earlier version of this used a single LDA (via a real
  // sibling .asm file, the same "inline" mechanism text12a.asm/
  // text12b.asm use) covering both the paused and active bit tests, but
  // that was only ever validated with musicEngine staying in bank 1.
  // Confirmed directly against a real project: once musicEngine is
  // relocated to another bank at all (see wrapRelocatableMusic's
  // goto-entry/return-bank1 trampoline), an "inline"-d file positioned
  // here breaks the build (DASM "Origin Reverse-indexed") even in a
  // bank with nothing else in it - almost certainly the same class of
  // local-label-scope corruption an embedded "asm ... end" block caused
  // at this exact position originally (see git history), just not fully
  // avoided by "inline"-ing a file the way it was for the bank-1-only
  // case. Two plain "if" lines cost a few more cycles than the single
  // LDA did, but work correctly relocated to any bank, which matters
  // far more for a project that actually needs music moved out of
  // bank 1 to fit at all.
  // Lets a sound effect sharing this channel (see soundfx.js's soundfx_play/channnel0duration+channnel1duration) mute music's
  // hardware output for its duration, then hand it back once that duration ends, WITHOUT any new dev var to remember what was
  // playing: the note that is due is always the last record this channel fetched (each is 2 bytes, and indexVar points right
  // after it), and its volume, AUDC and the rest of what it has in common with the notes of its instrument come from the line of
  // the instrument tables that lastAudcVar (the index of the instrument, see musicLastAudcVarName) picks. This does NOT freeze
  // anything: timerVar/indexVar keep advancing every frame regardless of whether a sound effect currently owns this channel's
  // hardware output, so by the time the effect ends, indexVar/pageVar already point at whichever note is genuinely due AT THAT
  // MOMENT, with timerVar already holding its true remaining length.
  //
  // Deliberately generated as part of THIS channel's per-frame check (which lives inside musicEngine's relocatable payload, see
  // wrapRelocatableMusic below) rather than spliced into commongamelogic, which is always fixed in bank 1: the data tables travel
  // to whatever bank musicEngine itself gets relocated to, so reading them from bank-1-fixed code would silently read the WRONG
  // bank's data once relocated (see bankJumpSuffix's comment). `if indexVar < 2` guards a fetch that has never happened yet on
  // this channel (indexVar still at its dim'd-0 default), which would otherwise wrap the read index to 254+.
  // The note being played starts where startPair says (at its markers, if it has any).
  const chipResumeLines = !startPair ? [] : [
    ...(instrumentVar ? tableLookupAsm(musicInstrumentVolumeTableName(), instrumentVar, 'temp4') : []),
    ...(volumeMarkers || hasNoWatch ? [
      ` temp5 = ${startPair.read}`,
      `_musicresume${channel}_cmark`,
      ' temp1 = temp5',
      ...resumeRead(),
      ` if temp1 < ${VOLUME_MARKER_BASE} then goto _musicresume${channel}_cnomark`,
      ...(hasNoWatch ? [` if temp1 = ${NOWATCH_MARKER} then goto _musicresume${channel}_cnext`] : []),
      ' temp4 = temp1 & 15',
      `_musicresume${channel}_cnext`,
      ' temp5 = temp5 + 1',
      ` goto _musicresume${channel}_cmark`,
      `_musicresume${channel}_cnomark`,
    ] : [
      ` temp1 = ${startPair.read}`,
      ...resumeRead(),
    ]),
    ' temp3 = temp1',
    ` if temp3 = 0 then goto _musicresume${channel}_rest`,
    ...(hasFixed ? [
      ...tableLookupAsm(musicInstrumentPitchTableName(), instrumentVar, 'temp6'),
      ` if temp6 = 255 then goto _musicresume${channel}_note`,
      ' temp3 = temp6',
    ] : []),
    ...(instrumentVar ? [
      `_musicresume${channel}_note`,
      ' temp1 = temp4',
      volumeWrite('resume'),
      ...tableLookupAsm(musicInstrumentTableName(), instrumentVar, 'temp1'),
      ` AUDC${channel} = temp1`,
      ` AUDF${channel} = temp3`,
      ` goto _musicresume${channel}_skip`,
    ] : []),
    `_musicresume${channel}_rest`,
    ` AUDV${channel} = 0`,
    ` AUDF${channel} = 0`,
  ];
  // (A channel of the shared player with the note's length in its byte, see musicSharedGroup: the start is the position less it.)
  const sharedLenShift = channelLenShift;
  const startLines = (plusOne) => (sharedLenShift === null ? [` temp1 = ${startPair.read}${plusOne ? ' + 1' : ''}`] : [' asm',
    `       lda ${resolveVar(musicPosVarName(channel))}`, ...Array(sharedLenShift).fill('       lsr'), '       and #3', '       sta temp1',
    `       lda ${resolveRW(musicIndexVarName(channel)).read}`, '       sec', '       sbc temp1', ...(plusOne ? ['       clc', '       adc #1'] : []),
    '       sta temp1', 'end']);
  const tiaResumeLines = !startPair && sharedLenShift === null ? [] : [
    ...startLines(false),
    ...resumeRead(),
    ...(instrumentVar ? tableLookupAsm(musicInstrumentVolumeTableName(), instrumentVar, 'temp4') : []),
    ...(volumeMarkers ? [
      ` if temp1 < ${VOLUME_MARKER_BASE} then goto _musicresume${channel}_novol`,
      ' temp4 = temp1 & 15',
      ...startLines(true),
      ...resumeRead(),
      `_musicresume${channel}_novol`,
    ] : []),
    ' temp3 = temp1',
    ...(hasTuned ? [` if temp3 < ${SHORT_FORM_FLAG} then goto _musicresume${channel}_tuned`] : []),
    // A rest or a hit.
    ...(hasFixed ? [
      ` temp1 = temp3 & ${REST_FLAG}`,
      ` if temp1 <> 0 then goto _musicresume${channel}_rest`,
      ...tableLookupAsm(musicInstrumentPitchTableName(), instrumentVar, 'temp5'),
      ` goto _musicresume${channel}_note`,
    ] : [` goto _musicresume${channel}_rest`]),
    ...(hasTuned ? [
      `_musicresume${channel}_tuned`,
      ' temp5 = temp3',
      ...(packedVolumes ? [
        ` temp1 = temp3 & ${TUNED_PACKED_FLAG}`,
        ` if temp1 = 0 then goto _musicresume${channel}_note`,
        ...unpackVolumeAsm(false),
      ] : []),
    ] : []),
    ...(instrumentVar ? [
      `_musicresume${channel}_note`,
      ' temp1 = temp4',
      volumeWrite('resume'),
      ...tableLookupAsm(musicInstrumentTableName(), instrumentVar, 'temp1'),
      ` AUDC${channel} = temp1`,
      ` AUDF${channel} = temp5`,
      ` goto _musicresume${channel}_skip`,
    ] : []),
    `_musicresume${channel}_rest`,
    ` AUDV${channel} = 0`,
    ` AUDF${channel} = 0`,
  ];
  const resumeCheck = !hasSoundEffectDuration ? [] : [
    ` if ${durationVar} <> 1 then goto _musicresume${channel}_skip`,
    ` if !${activeBit} then goto _musicresume${channel}_skip`,
    ...(chip ? chipResumeLines : tiaResumeLines),
    `_musicresume${channel}_skip`,
  ];

  // Hand-written 6502 for the part of channelBody that runs literally
  // every frame for every channel regardless of project shape: the
  // pause/active gate and the timer decrement. An earlier version of
  // this broke once musicEngine relocated to a non-bank-1 bank ("Unknown
  // Mnemonic 'jmp _music0_skip'") - root-caused directly against that
  // failing build's  DASM listing: bB auto-prefixes every ordinary
  // label STATEMENT (e.g. "_music0_skip", defined far below as a normal
  // bB label, not inside this asm block) with "." to make it a DASM
  // local label (confirmed straight from the listing: "_musicresume0_skip"
  // compiled to ".musicresume0_skip"), but content inside "asm...end" is
  // passed through completely unmodified - a plain "jmp _music0_skip"
  // in here was really jumping to a DIFFERENT, undefined symbol, not the
  // real (dot-prefixed) label at all. In bank 1's densely-populated
  // code that plain name may have coincidentally matched some unrelated
  // global symbol elsewhere in the project (silently jumping to the
  // wrong place rather than failing to build); a mostly-empty relocated
  // bank had nothing to coincidentally match, so DASM correctly reported
  // it as genuinely undefined instead. Fixed by referencing the SAME
  // dot-prefixed local name ("._music{channel}_skip") bB itself already
  // generates for that label, rather than avoiding the jump.
  const activeMask = `$${(1 << musicChannelActiveBit(channel)).toString(16).toUpperCase()}`;
  const bothMask = `$${((1 << musicPausedBit) | (1 << musicChannelActiveBit(channel))).toString(16).toUpperCase()}`;
  if (sharedSlot !== -1) return {body: '', subroutine: null};
  const channelBody = [
    ...resumeCheck,
    ' asm',
    // Not paused and active in one test: of the two bits only the active one may be set.
    '       lda ' + flagsVar,
    '       and #' + bothMask,
    '       cmp #' + activeMask,
    '       beq _music' + channel + '_hp_active',
    '       jmp ._music' + channel + '_skip',
    '_music' + channel + '_hp_active',
    '       dec ' + timerVar,
    // "dec" already sets Z exactly the way the very next check needs -
    // on a channel with no arpeggio, nothing runs between here and that
    // check (arpApply is a no-op array whenever !hasArpeggio - see its
    // definition), so those flags are still live and this can
    // branch straight off them instead of falling out to a separately
    // bB-compiled "if timerVar <> 0 then goto skip", which would
    // otherwise re-load timerVar from RAM a moment after this same
    // "dec" already read it. Only safe here specifically because
    // arpApply (a real run of bB-compiled comparisons when arpeggio IS
    // in use) would clobber Z before that separate check ever ran -
    // left as the original two-step form in that case, unchanged.
    ...(hasArpeggio ? [
      'end',
    ] : [
      '       beq _music' + channel + '_hp_fetch',
      '       jmp ._music' + channel + '_skip',
      '_music' + channel + '_hp_fetch',
      'end',
    ]),
    ...arpApply,
    ...(hasArpeggio ? [` if ${timerVar} <> 0 then goto _music${channel}_skip`] : []),
    ...pagedReadLines(tables, pageVar, indexVar, channel),
    ...skipInstrumentMarkers,
    ...skipEnvelopeMarkers,
    ...pageBreakCheck,
    ` if temp1 <> ${LOOP_SENTINEL} then goto _music${channel}_read`,
    // Single-pattern song (the common case, and the only case before
    // pattern reuse existed): identical to the original behavior,
    // unconditionally back to page 0 (there's only ever the one page/
    // pattern to go back to) once looping is confirmed.
    //
    // Multi-position song: LOOP_SENTINEL means "this PATTERN's  data
    // just ended", not necessarily the whole sequence - always advance
    // to the next sequence position first, and only consult the loop
    // bit (same as before) once that advance actually runs off the end
    // of the sequence. musicSeqTableName's  table turns whatever
    // sequence position that lands on into the page that position's
    // pattern data starts at - the actual reuse: several positions can
    // (and do, for a repeated pattern) resolve to the exact same page.
    ...(multiSeq ? [
      // Checked BEFORE ever touching seqPosVar - if the group currently
      // playing still owes repeats (see musicSeqRepeatVarName), this
      // just counts one off and jumps straight to the shared re-peek
      // tail below (_seqrestart), re-reading the SAME group's  start
      // page again rather than moving to the next sequence position at
      // all. Only once a group's  repeats are exhausted does this
      // fall through to the ordinary advance-or-wrap logic, completely
      // unchanged from before repeat groups existed - so a project with
      // no repeated patterns anywhere never even generates this check
      // (seqRepeatVar is null then).
      // Masked against THIS channel's  nibble only (see
      // musicSeqRepeatVarName's  comment) - temp1 holds channel 0's
      // count via a plain & mask, or channel 1's via / 16, matching
      // soundfx.js's  envelopeConfig convention exactly. The
      // decrement itself (-1 for channel 0, -16 for channel 1) only
      // ever touches THIS channel's  nibble, safe without any
      // cross-channel coordination since the other nibble's  bits
      // are far enough away to never be affected by a single-nibble
      // borrow (temp1 = 0 is checked first, so this never underflows
      // past 0 into the other nibble either).
      ...(seqRepeatVar ? [
        seqRepeatHigh ? ` temp1 = ${seqRepeatVar} / 16` : ` temp1 = ${seqRepeatVar} & 15`,
        ` if temp1 = 0 then goto _music${channel}_seqadvance`,
        seqRepeatHigh ? ` ${seqRepeatVar} = ${seqRepeatVar} - 16` : ` ${seqRepeatVar} = ${seqRepeatVar} - 1`,
        // pageVar isn't touched by hitting LOOP_SENTINEL itself - it's
        // left on whatever page the pattern's LAST page happened to be
        // (only equal to its FIRST/start page when the pattern fits in
        // one page). A repeat replays this SAME position's pattern from
        // its  start, so pageVar needs the same explicit reset the
        // advance branch below already gives it - without this, a
        // repeated pattern spanning more than one page replayed only its
        // last (partial) page instead of the whole thing, hit
        // LOOP_SENTINEL again almost immediately, and sounded like an
        // extra, garbled repeat. seqPosVar hasn't moved yet, so this is
        // the exact same lookup the advance branch's  pageVar reset
        // uses, just reached from here instead.
        ...buildPageResetLines('repeat'),
        ` goto _music${channel}_seqrestart`,
        `_music${channel}_seqadvance`,
      ] : repeatsPacked ? [
        // (Packed: the repeats left are the top bits of posVar.)
        ` temp1 = ${posVar} & ${layout.repMask}`,
        ` if temp1 = 0 then goto _music${channel}_seqadvance`,
        ` ${posVar} = ${posVar} - ${1 << layout.repShift}`,
        ...buildPageResetLines('repeat'),
        ` goto _music${channel}_seqrestart`,
        `_music${channel}_seqadvance`,
      ] : []),
      ...chipFinishedSetLines,
      ...(posVar ? [
        // (Packed: the position is the bits above the page; the length it is checked against is shifted up as they are, into temp2.)
        ` ${posVar} = ${posVar} + ${1 << layout.seqShift}`,
        ...(multiSong ? [
          music.seqLenPerChannel ? ` temp2 = ${musicSeqLenTableName(channel)}[${songIndexVar}]` : ` temp2 = ${seqLenExpr}`,
          ...(layout.seqShift ? [' asm', ...Array(layout.seqShift).fill('       asl temp2'), 'end'] : []),
        ] : []),
        ` temp1 = ${posVar} & ${layout.seqMask}`,
        ` if temp1 <> ${multiSong ? 'temp2' : Number(channelSeqLen) << layout.seqShift} then goto _music${channel}_seqcontinue`,
      ] : [
        ` ${seqPosVar} = ${seqPosVar} + 1`,
        ...(multiSong && music.seqLenPerChannel ? [` temp2 = ${musicSeqLenTableName(channel)}[${songIndexVar}]`] : []),
        ` if ${seqPosVar} <> ${channelSeqLen} then goto _music${channel}_seqcontinue`,
      ]),
      ` if ${loopBit} then goto _music${channel}_seqwrap`,
      ...suppressibleWrite('audvseqend', ` AUDV${channel} = 0`),
      ` ${activeBit} = 0`,
      ...finishCheck,
      ` goto _music${channel}_skip`,
      `_music${channel}_seqwrap`,
      posVar ? ` ${posVar} = ${posVar} & ${keepOut(layout.seqMask)}` : ` ${seqPosVar} = 0`,
      `_music${channel}_seqcontinue`,
      // The new entry's page, and its repeats left: from the repeat table (by the song's slice of the combined table, the song's table,
      // or the one table) into temp1, then into this channel's nibble of the shared counter, or (packed) its nibble shifted up into the
      // repeat bits of posVar. Each channel's advance runs at a frame of that channel, so only this channel's bits are written.
      ...buildPageResetLines('advance'),
      ...(seqRepeatVar || repeatsPacked ? [
        ...(repeatsPacked ? seqIndexLines : []),
        ...(multiSong ? (music.combinedSeqTables ? [
          ` temp1 = ${musicSongSeqOffsetTableName()}[${songIndexVar}]`,
          ` temp1 = temp1 + ${seqIndexVar}`,
          ` temp1 = ${repeatTable(musicCombinedSeqRepeatTableName())}[temp1]`,
        ] : [
          ...music.songs.map((song, i) => {
            const isLast = i === music.songs.length - 1;
            const nextLabel = `_music${channel}_seqrepsong${song.songIndex}_next`;
            const lookup = song.totalSteps > 1 ?
              ` temp1 = ${repeatTable(musicSeqRepeatTableName(song.songIndex))}[${seqIndexVar}]` :
              ` temp1 = 0`;
            return isLast ? lookup : [
              ` if ${songIndexVar} <> ${song.songIndex} then goto ${nextLabel}`,
              lookup,
              ` goto _music${channel}_seqreptable_done`,
              nextLabel,
            ].join('\n');
          }),
          `_music${channel}_seqreptable_done`,
        ]) : [` temp1 = ${repeatTable(musicSeqRepeatTableName())}[${seqIndexVar}]`]),
        ...(seqRepeatVar ? [seqRepeatHigh ?
          ` ${seqRepeatVar} = (${seqRepeatVar} & $0F) | (temp1 & $F0)` :
          ` ${seqRepeatVar} = (${seqRepeatVar} & $F0) | (temp1 & $0F)`] : [
            ' asm',
            '       lda temp1',
            ...(seqRepeatHigh ? ['       lsr', '       lsr', '       lsr', '       lsr'] : ['       and #15']),
            ...Array(layout.repShift).fill('       asl'),
            '       sta temp1',
            'end',
            ` ${posVar} = (${posVar} & ${keepOut(layout.repMask)}) | temp1`,
          ]),
      ] : []),
      ...(seqRepeatVar || repeatsPacked ? [`_music${channel}_seqrestart`] : []),
    ] : [
      ` if ${loopBit} then goto _music${channel}_loopreset`,
      ...suppressibleWrite('audvsingleend', ` AUDV${channel} = 0`),
      ` ${activeBit} = 0`,
      ...finishCheck,
      ` goto _music${channel}_skip`,
      `_music${channel}_loopreset`,
      // (A single song's list starts where its first entry is, see buildMusicPlayResetBody.)
      ...(multiPage ? [` ${pageVarWrite} = ${multiSong ? 0 : singleSong.channelStartPage[channel] || 0}`] : []),
    ]),
    ` ${indexVarWrite} = 0`,
    ...pagedReadLines(tables, pageVar, indexVar, channel),
    ...skipInstrumentMarkers,
    ...skipEnvelopeMarkers,
    `_music${channel}_read`,
    ...(chip ? [
      // A note of the chip is a hit (1 byte, the duration), a note with its pitch stored (the pitch and the duration) or a rest (0 and
      // the duration), with markers before it for the volume and the watch (see noteBytes): temp1 is the first byte and temp2 the next.
      ...(startPair ? [` ${startPair.write} = ${indexVar}`] : []),
      ...defaultVolumeLines,
      ...(hasNoWatch ? [' temp5 = 1'] : []),
      ...(volumeMarkers || hasNoWatch ? [
        `_music${channel}_cmark`,
        ` if temp1 < ${VOLUME_MARKER_BASE} then goto _music${channel}_cnomark`,
        ...(hasNoWatch ? [` if temp1 = ${NOWATCH_MARKER} then goto _music${channel}_cnw`] : []),
        ' temp4 = temp1 & 15',
        ` goto _music${channel}_cnext`,
        ...(hasNoWatch ? [`_music${channel}_cnw`, ' temp5 = 0'] : []),
        `_music${channel}_cnext`,
        ` ${advanceIndex(1)}`,
        ...pagedReadLines(tables, pageVar, indexVar, channel),
        ` goto _music${channel}_cmark`,
        `_music${channel}_cnomark`,
      ] : []),
      ' temp3 = temp1',
      ` if temp3 = 0 then goto _music${channel}_crest`,
      ...(hasFixed ? [
        ...tableLookupAsm(musicInstrumentPitchTableName(), instrumentVar, 'temp6'),
        ` if temp6 = 255 then goto _music${channel}_ctuned`,
        ` ${timerVar} = temp3`,
        ' temp3 = temp6',
        ` ${advanceIndex(1)}`,
        ` goto _music${channel}_cnote`,
      ] : []),
      `_music${channel}_ctuned`,
      ` ${timerVar} = temp2`,
      ` ${advanceIndex(2)}`,
      ...(instrumentVar ? [
        `_music${channel}_cnote`,
        ...noteLines,
        ` goto _music${channel}_skip`,
      ] : []),
      `_music${channel}_crest`,
      ` ${timerVar} = temp2`,
      ` ${advanceIndex(2)}`,
      ...restLines,
    ] : [
      // A note of the TIA is 1 or 2 bytes, or 3 with a volume marker, read by the last peek (see SHORT_FORM_FLAG): temp1 is its first byte
      // and temp2 the next. Decoded in assembly (as bB statements each test stored its result and loaded it again): the volume (a marker's,
      // or the instrument's), then a note with its pitch stored (the first byte under 128: the pitch, the duration in the next byte, with
      // the volume in its high nibble when the note has the packed flag), or a rest or a hit (the duration in the low 5 bits of the first
      // byte, or those bits being 0, in the next byte). The watch is the same flag of the first byte for both kinds of note, so it is
      // tested once, at the note.
      ' asm',
      ...(startPair ? [`       lda ${indexVar}`, `       sta ${startPair.write}`] : []),
      ...(lenStoreLines.length ? [`       lda ${indexVar}`, '       pha'] : []),
      ...(volumeMarkers ? [
        '       lda temp1', `       cmp #${VOLUME_MARKER_BASE}`, `       bcc ${asmLabel('novol')}`,
        '       and #15', '       sta temp4',
        ...asmAdvance(1),
        ...asmRead(),
        `       jmp ${asmLabel('volset')}`,
        asmLabel('novol'),
      ] : []),
      ...(volumeOverrides ? [`       ldx ${instrumentVar}`, `       lda ${musicInstrumentVolumeTableName()},x`, '       sta temp4'] : []),
      ...(volumeMarkers ? [asmLabel('volset')] : []),
      '       lda temp1',
      '       sta temp3',
      ...(hasTuned ? [
        `       bmi ${asmLabel('short')}`,
        ...asmAdvance(2),
        ...(packedVolumes ? [
          '       lda temp3', `       and #${TUNED_PACKED_FLAG}`, `       beq ${asmLabel('notpacked')}`,
          '       lda temp2', '       lsr', '       lsr', '       lsr', '       lsr', '       sta temp4',
          '       lda temp2', '       and #15', '       sta temp2',
          asmLabel('notpacked'),
        ] : []),
        '       lda temp2', `       sta ${timerVar}`,
        '       lda temp3', '       sta temp5',
        `       jmp ._music${channel}_note`,
        asmLabel('short'),
      ] : []),
      '       and #31', `       beq ${asmLabel('blong')}`, `       sta ${timerVar}`,
      ...asmAdvance(1),
      `       jmp ${asmLabel('bdone')}`,
      asmLabel('blong'),
      '       lda temp2', `       sta ${timerVar}`,
      ...asmAdvance(2),
      asmLabel('bdone'),
      ...(hasFixed ? [
        '       lda temp3', `       and #${REST_FLAG}`, `       beq ${asmLabel('fixed')}`, `       jmp ._music${channel}_rest`,
        asmLabel('fixed'),
        `       ldx ${instrumentVar}`, `       lda ${musicInstrumentPitchTableName()},x`, '       sta temp5',
      ] : [`       jmp ._music${channel}_rest`]),
      'end',
      ...(instrumentVar ? [
        `_music${channel}_note`,
        ...lenStoreLines,
        ...watchLines('n'),
        ...tiaNoteLines,
        ` goto _music${channel}_skip`,
      ] : []),
      `_music${channel}_rest`,
      ...lenStoreLines,
      ...tiaRestLines,
    ]),
    `_music${channel}_skip`,
  ].join('\n');
  return {
    body: channelBody,
    subroutine: [buildPageDispatchSubroutine(channel, tables, dispatchPageVar, dispatchPageLines), buildMarkersSubroutine(), buildInstrumentMarkerSubroutine(),
      buildEnvelopeMarkerSubroutine()].filter(Boolean).join('\n\n') || null,
  };
});
