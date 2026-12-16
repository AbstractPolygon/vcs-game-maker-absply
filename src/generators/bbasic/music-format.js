'use strict';

// The music data's format (see generators/bbasic/music.js): the numbers that mark its bytes, and the names of its tables and
// variables, shared by the generator and the players (music-channel-player.js, music-shared-player.js).
import {flagPoolBit, flagPoolVar} from './flag-pool';

// How many frames one event (a note or a rest) holds at most, the duration being a byte: a longer note is written as several events (see
// the final chunking pass in flattenPatternEvents). The duration of an event stays below VOLUME_MARKER_BASE: the resume of a sound effect
// looks at the byte before a note for a volume marker.
export const MAX_EVENT_FRAMES = 223;
// Same numeric limit as MAX_EVENT_FRAMES_WITH_ARPEGGIO (both are bounded by
// a 4-bit nibble), but a separate name since they bound conceptually
// different things - one a note's held duration, the other how many frames
// between arpeggio flips.
export const MAX_ARPEGGIO_SPEED_FRAMES = 15;
// AUDV is 0-15 (now up to 0-239 once a "note played" watch index is packed
// into its  spare high nibble - see eventsToPages/
// MAX_WATCHED_NOTE_PLAYED_INSTRUMENTS), so 255 in that byte position is
// still unambiguous as "end of song's data, loop back to the start" - same
// convention the reference bB file this format is based on uses for its
// background music channel.
export const LOOP_SENTINEL = 255;
// A single "data" table can only hold MAX_DATA_TABLE_VALUES bytes (a real
// batari Basic limit - the index is a single byte). A channel needing more
// than that spans several tables ("pages") instead - this sentinel, also in
// the AUDV position, means "end of this page, not the whole song - advance
// to the next page's table and keep reading" (see generateMusicChecks).
export const PAGE_BREAK_SENTINEL = 254;
// Also in the AUDV position (same convention as LOOP_SENTINEL/
// PAGE_BREAK_SENTINEL above) - means "this isn't a note at all, it's an
// instrument change: the next byte is an index into the shared instrument
// table (see musicInstrumentTableName/resolveProjectMusic's
// instrumentBytes) - apply it, then keep reading for the real note that
// follows" (see generateMusicChecks). Safely below PAGE_BREAK_SENTINEL/
// LOOP_SENTINEL and above the highest a real AUDV byte can ever legitimately
// reach (15 | (14 << 4) = 239, see MAX_WATCHED_NOTE_PLAYED_INSTRUMENTS's
// cap), so it can never collide with either.
export const INSTRUMENT_CHANGE_SENTINEL = 253;
// Also in the AUDV position (same convention as the sentinels above) - means
// "this isn't a note at all, it's an envelope-config change: the next byte
// is either an index into the shared project-wide envelope-config pool (see
// registerEnvelopeConfig in generators/bbasic/soundfx.js) or
// NO_ENVELOPE_SENTINEL (envelope off for this channel from here on) - apply
// it, then keep reading for the real note that follows (see
// buildEnvelopeMarkerSubroutine below). Unlike AUDC/arpeggio (which only
// ever depend on the CURRENT instrument, so only need re-applying on an
// actual instrument change), a note's  envelope config also depends on
// its  peak volume (AUDV), which can differ note-to-note even on the
// same instrument - so this marker is emitted whenever the SELECTOR
// (config index, or "off") changes, not just on an instrument change,
// though in practice most consecutive notes share both. One value below
// INSTRUMENT_CHANGE_SENTINEL, still safely above the highest real AUDV byte
// (239).
export const ENVELOPE_CHANGE_SENTINEL = 252;
// What the notes of an instrument have in common (the sound type and the arpeggio, the volume, the "note played" watch, the pitch of a
// hit) is not stored with every note: it is a line of the instrument tables (see resolveProjectMusic), picked by an
// INSTRUMENT_CHANGE_SENTINEL marker.
// A note or a rest on a channel of the TIA is 1 or 2 bytes, by the top bit of the first one:
//  - top bit clear: a note with its pitch stored: the pitch (AUDF, 5 bits), TUNED_PACKED_FLAG and WATCH_FLAG above it, then a byte of
//    duration (in frames);
//  - top bit set (SHORT_FORM_FLAG): a rest (REST_FLAG) or a hit, a note that has the pitch of its instrument (WATCH_FLAG for the note);
//    the duration is in the low 5 bits when it is 1 to 31 frames, else those bits are 0 and a byte of duration follows.
// The chip of DPC+ has pitch numbers up to 255 (8 bits), so a note or a rest on a channel of the chip has no flags: a rest is a first byte of
// 0 and a duration, a hit is just its duration (the instrument has its pitch), a note with its pitch stored is the pitch and the
// duration. Its "note played" watch and its volume are markers before the note (see NOWATCH_MARKER and VOLUME_MARKER_BASE).
export const SHORT_FORM_FLAG = 128;
export const REST_FLAG = 32; // of a short form
export const WATCH_FLAG = 64; // the note starts a watched instrument's note
export const TUNED_PACKED_FLAG = 32; // of a note with its pitch stored: its volume is in the high nibble of the duration byte
export const SHORT_FORM_FRAMES = 31;
// A note with a volume other than the volume of its instrument says so one of three ways. On the TIA, a note with its pitch stored and 15
// frames or less (and not of volume 14) has the volume in the high nibble of its duration byte (the duration in the low one) and
// TUNED_PACKED_FLAG on its first byte; any other has a 1-byte marker before it: this plus the volume (0-15), for that note only. On the
// chip it is always the marker. A watched instrument's note on the chip counts as a watched note unless a 1-byte NOWATCH_MARKER comes
// before it (the events of a note written as several: only the first starts the note).
export const VOLUME_MARKER_BASE = 224;
export const NOWATCH_MARKER = 240;
export const PACKED_DURATION_LIMIT = 15;
export const UNPACKABLE_VOLUME = 14;
// A generous ceiling on how many pages one channel can spread across, purely
// as a sanity guard against a pathologically long song generating enormous
// amounts of dispatch code - not a hard format limit. Applies to the SUM of
// pages across every song included for playback (see resolveProjectMusic),
// not one song alone, now that a project can reference more than one -
// raised from the original single-song value of 8 since that budget is now
// shared project-wide.
export const MAX_MUSIC_PAGES = 16;

// Matches ARPEGGIO_RANGE_* in blocks/soundfx.js by array index. Each token
// names one of the 6 pitch variants precomputed once per note-fetch (see
// generateMusicChecks' arpApply): B=base, A=alt (base - interval), UB/UA=one
// octave up, DB/DA=one octave down. Played in order, one per arpeggioSpeed
// frames, looping back to the start once the sequence ends. Duplicated here
// rather than imported from utils/music-playback.js's  copy (which
// mirrors this exactly, just with longer token names) - that module already
// imports from this one (effectiveTempo), and importing back would make the
// two circular.
export const ARPEGGIO_PHASE_SEQUENCES = [
  ['B', 'A'], // UP 1 OCT
  ['A', 'B'], // DOWN 1 OCT
  ['B', 'A', 'UB', 'UA'], // UP 2 OCT
  ['B', 'A', 'DB', 'DA'], // DOWN 2 OCT
  ['B', 'A', 'B'], // UP-DOWN 1 OCT
  ['B', 'A', 'UB', 'UA', 'UB', 'A'], // UP-DOWN 2 OCT
];

// Canonical (pre-letter-assignment) names for this feature's hidden
// variables - passed through nameDB_.getName(..., DEVELOPER_VARIABLE_TYPE)
// both when reserving a letter (see bbasic.js's pre-scan) and again at every
// generation call site below, matching the established convention (see
// collisionMoveOldXVar/canonicalDistanceVarName).
export const musicIndexVarName = (channel) => `musicCh${channel}Index`;
export const musicTimerVarName = (channel) => `musicCh${channel}Timer`;
// This channel's  CURRENT instrument byte (AUDC|arpeggioSpeed<<4) - kept
// up to date only at an actual INSTRUMENT_CHANGE_SENTINEL marker (see
// generateMusicChecks), not on every note fetch, now that AUDC is no longer
// part of the regular per-note record at all (see eventsToPages'
// comment on why). Needed specifically for the music/sound-effect
// interleaving feature's  resume logic: restoring AUDC once a sound
// effect's  hold on this channel ends used to just re-read the last-
// fetched record's  AUDC byte at a fixed offset from indexVar, which
// only worked because every record always had exactly one - a record with
// no AUDC byte of its  at all has no such offset to re-read, so this
// dev var is what resumeCheck copies from instead.
export const musicLastAudcVarName = (channel) => `musicCh${channel}LastAudc`;
// Only for a channel of the TIA that a sound effect can interrupt (see the resume check in generateMusicChecks): where the record of the
// note being played starts in its page, as the records have different sizes.
export const musicStartVarName = (channel) => `musicCh${channel}Start`;
// Only reserved/used for a channel whose data spans more than one page (see
// eventsToPages/MAX_DATA_TABLE_VALUES) - which table (of that channel's
// set) is currently being read.
export const musicPageVarName = (channel) => `musicCh${channel}Page`;
// Only reserved/used for a song whose sequence references more than one
// pattern (see resolveProjectMusic) - which position in the SONG's
// sequence this channel is currently playing through. Each DISTINCT pattern
// is only ever encoded once (see channelPages/patternStartPage in
// resolveProjectMusic), so a pattern repeated at several sequence positions
// needs this to know which page to jump BACK to once the current one's data
// runs out - musicPageVarName alone can't tell "which occurrence" apart,
// since the same pattern (and so the same starting page) can be reached from
// more than one sequence position.
export const musicSeqPosVarName = (channel) => `musicCh${channel}SeqPos`;
// A channel's page, list position and repeats left in one byte (see musicPosLayout).
export const musicPosVarName = (channel) => `musicCh${channel}Pos`;
// How a channel's page, list position and repeats left are kept: packed in one byte (musicPosVarName) where they fit in 8 bits, the page in
// the low bits, the position above it and the repeats left above that, each as few bits as the songs need (the page: up to the channel's
// pages; the position: up to the longest list, which it counts to; the repeats: up to the most an entry starts with). Not packed (the page,
// position and shared repeat variables, as before) when they do not fit, or when no more than one of the three is needed.
export const bitsFor = (max) => (max <= 0 ? 0 : Math.floor(Math.log2(max)) + 1);
export const musicPosLayout = (songs, channel, pageCount, multiSeq, hasRepeats) => {
  const pageBits = pageCount > 1 ? bitsFor(pageCount - 1) : 0;
  const seqBits = multiSeq ? bitsFor(Math.max(1, ...songs.map((song) => song.sequenceLengths[channel] ?? song.sequenceLength))) : 0;
  const repBits = multiSeq && hasRepeats ? bitsFor(Math.max(0, ...songs.map((song) => (song.repeatsMax || {})[channel] || 0))) : 0;
  const packed = [pageBits, seqBits, repBits].filter(Boolean).length >= 2 && pageBits + seqBits + repBits <= 8;
  return {packed, pageBits, seqBits, repBits, seqShift: pageBits, repShift: pageBits + seqBits, pageMask: (1 << pageBits) - 1,
    seqMask: ((1 << seqBits) - 1) << pageBits, repMask: ((1 << repBits) - 1) << (pageBits + seqBits)};
};
// Only reserved/used for a project where some included song's  Sequence
// list actually repeats a pattern several times in a row (see
// resolveProjectMusic's  groups/sequenceRepeatCount, and blocks/music.js's
// {id, patternId, count} shape a resized Sequence chip produces) - how many
// MORE times, after the one currently playing, a channel should replay the
// pattern at its current sequence position before actually advancing to the
// next one. Counting this down at the runtime pattern-transition point (see
// generateMusicChecks) rather than storing one flat sequence-table entry per
// real repeat (an earlier version of this) is what lets a resized-to-
// repeat-8-times chip cost a fixed couple bytes of ROM instead of 8.
//
// ONE SHARED byte for every channel, not one per channel - channel 0's
// count lives in the low nibble, channel 1's in the high nibble, same
// packed-nibble convention soundfx.js's  envelopeConfig already uses
// for its  per-channel envelope-config index (see soundfx_play/
// generateEnvelopeChecks there). Each channel only ever reads/writes its
// nibble (via & $0F / / 16, masking the other nibble off before writing
// - see generateMusicChecks), never the other channel's, so this is safe
// without any cross-channel coordination despite being one shared var - a
// genuinely different situation from seqPosVar/pageVar, which track state
// that would need actual synchronization to safely share (not attempted
// here). The cost of packing: a repeat count is capped at 16 total plays
// (a 4-bit nibble only reaches 15 repeats-remaining) - well past any
// realistic use, and still adjustable per group independently either way.
export const musicSeqRepeatVarName = (channel = 0) => (Number(channel) >= 2 ? 'musicRepB' : 'musicRep');
export const MAX_SEQ_REPEAT_COUNT = 16;
// One shared byte (not a var per flag/channel) holding every boolean the
// music player needs project-wide - dev vars are a hard-capped, only
// 25-of-them, project-wide resource, and this used to cost 3 vars
// (playing/loop/justStopped) plus 1 more PER CHANNEL (active) by itself.
// Bit layout (see musicPlayingBit/musicLoopBit/musicJustStoppedBit/
// musicChannelActiveBit below), each bit read/written individually via bB's
// var{n} bit syntax (already used elsewhere, e.g. sprites.js's
// CTRLPF{2}) so setting one flag never disturbs the others.
export const musicFlagsVarName = () => 'musicFlags';
// "Spread pattern changes over frames" (Options tab: musicSpreadPatternChanges, on unless turned off): a flag pool family (see flag-pool.js) of the shared player
// (see musicSharedGroup): bit 0 a channel went to its next pattern this frame, bit n the channel of slot n waited a frame. Only with the
// shared player; the channels that play by themselves (a voice's notes, an arpeggio on the DPC+ chip, ...) do not wait.
export const MUSIC_SPREAD_FAMILY = 'musicSpreadFlags';
export const musicSpreadBits = (music, config) =>
  (config && config.musicSpreadPatternChanges !== false && music && music.shared ? music.shared.channels.map((_, slot) => slot) : []);
// The family's bits in the flag pool: none when they are spare bits of the music flags (music.spreadFlagBits, see reserveMusicDevVars).
export const musicSpreadPoolBits = (music) =>
  (music && music.spread && !music.spreadFlagBits ? music.shared.channels.map((_, slot) => slot) : []);
// Where bit n of the family is: the variable (canonical name) and the bit number in it.
export const musicSpreadAt = (music, bit) => (music.spreadFlagBits ? {varName: musicFlagsVarName(), bit: music.spreadFlagBits[bit]} :
  {varName: flagPoolVar(MUSIC_SPREAD_FAMILY), bit: flagPoolBit(MUSIC_SPREAD_FAMILY, bit)});
export const musicPlayingBit = 0;
export const musicLoopBit = 1;
export const musicJustStoppedBit = 2;
// Channels 0/1 get bits 3/4 - independent per channel (unlike the shared
// playing bit) since two channels almost never run out of data at the same
// time (e.g. one full of short rests, the other one long sustained note).
// Gating each channel's  per-frame processing on the shared "playing"
// bit alone meant whichever channel finished first would freeze every OTHER
// channel's audio at whatever it happened to be at that instant, instead of
// letting it reach its  natural end and mute itself.
export const musicChannelActiveBit = (channel) => (Number(channel) >= 2 ? Number(channel) + 4 : 3 + Number(channel));
// Shared across every channel (like playing/loop/justStopped, unlike the
// per-channel active bits above) - set by music_pause_song, cleared by
// music_unpause_song, checked first thing in generateMusicChecks'
// per-channel body, before even the active-bit check, so a paused channel's
// timer never decrements and its data table is never advanced while set -
// the exact note playing at the moment of the pause just keeps sounding,
// unchanged, until unpaused. Bit 5 (not 3+channel) so it stays clear of the
// per-channel active bits even if a couple more channels are ever added.
export const musicPausedBit = 5;
// Overflow byte(s) for resolveMusicEventFlags below, only reserved once a
// project's  distinct one-shot music event watches (sequence-chip-
// finished AND note-played-by-instrument, sharing one pool - see that
// function's  comment) exceed the 2 spare bits (6-7, right above/below)
// musicFlagsVarName's  byte still has free. byteIndex picks which
// overflow byte (0 = the first 8 slots past the initial 2, 1 = the next 8,
// ...) - unlike the single fixed overflow byte this used to be split into
// (one for chip-finished, a separate one/two for note-played), a project
// mixing both watch types now only pays for as many TOTAL overflow bytes as
// its TOTAL watch count actually needs, not one set per feature.
export const musicEventFlagsOverflowVarName = (byteIndex) => `musicEvtFlags${byteIndex}`;

// Only reserved/used for a channel with at least one arpeggiating note (see
// musicChannelHasArpeggio) - all of these describe the CURRENTLY PLAYING
// note (reset/recomputed at note-fetch time in generateMusicChecks), not the
// song as a whole. Base/alt (B/A) are precomputed once per fetch, since they
// only ever change when the note itself changes - the up/down-octave
// variants (UB/UA/DB/DA) are NOT similarly cached (that used to cost 4 more
// dev vars per channel, and dev vars are a hard-capped, project-wide, only
// 25-of-them resource) - see arpApply in generateMusicChecks, which derives
// them from base/interval on the spot, only on the rare frame a flip
// actually lands on one of them.
// The speed (0-15) and range (0-5) of the arpeggio, speed | (range << 4), are the instrument's line of _musicInstrArpSpeed
// (musicInstrumentArpSpeedTableName), read by the channel's instrument byte when they are needed: no byte for them (there was one, a copy
// made at each instrument change).
// Counter (frame countdown, 0-MAX_ARPEGGIO_SPEED_FRAMES) and phase (which
// note in the cycle, 0 - the longest ARPEGGIO_PHASE_SEQUENCES entry has 6
// steps) used to be two separate dev vars - counter fits a nibble exactly
// (0-15), phase comfortably fits the other one (0-5) - packed into one
// shared byte the same way arpBaseIntervalVar packs
// their  two fields each. Counter in the LOW nibble (every frame this
// channel arpeggiates, it's decremented and compared - see arpApply's
// hot-path checks, which only need a cheap "& 15"/no-shift-at-all), phase in
// the HIGH nibble (only touched on the rare frame a flip actually happens,
// so it can afford the "/16"/"*16" a nibble in that position needs).
export const musicArpCounterPhaseVarName = (channel) => `musicCh${channel}ArpCounterPhase`;
// The shared player's arpeggio (see buildSharedPlayer): the base pitch (bits 0-4) and the step of the arpeggio's pattern (bits 5-7, 7 when
// the next note has to start it again: its instrument has another interval) in one byte, the interval being the instrument's (its line of
// _musicInstrArpInterval); the frame countdown in the spare bits of the page/position/repeats byte (see musicSharedGroup), or in this byte
// for it alone when they are not enough.
export const musicArpBasePhaseVarName = (channel) => `musicCh${channel}ArpBasePhase`;
export const musicArpCounterVarName = (channel) => `musicCh${channel}ArpCounter`;
// Base (0-31) and interval (0-7) merged into one shared byte - base |
// (interval << 5) - the exact same layout the AUDF data byte itself already
// uses (see eventsToPages), so this is literally just stored as-is straight
// from the fetched byte, no packing math needed at fetch time at all. Alt
// (base - interval) is no longer cached in its  dev var either - every
// place that used to read the base or alt dev var directly now derives
// whichever it needs from this one, only on the rare frame a flip actually
// lands on it (see arpApply's computeLines).
export const musicArpBaseIntervalVarName = (channel) => `musicCh${channel}ArpBaseInterval`;
export const musicDataTableName = (channel, page) => `_musicCh${channel}Data${page}`;
// The shared instrument lookup table (see resolveProjectMusic's
// instrumentBytes build pass and eventsToPages'  INSTRUMENT_CHANGE_SENTINEL
// marker) - one AUDC|arpeggioSpeed<<4 byte per distinct instrument, indexed
// in the same stable order instrumentBytes itself uses. Project-wide, not
// per-channel or per-song, since an instrument's  byte value means the
// same thing regardless of which channel or song plays it.
export const musicInstrumentTableName = () => '_musicInstruments';
// The other tables of the instrument lines (see instrumentSetOf), by the same index: volume; the watch index of "When note played"
// (shifted up a nibble); the arpeggio speed with its range, and its interval (shifted up 5 bits), for a channel that arpeggiates.
export const musicInstrumentVolumeTableName = () => '_musicInstrVolume';
export const musicInstrumentWatchTableName = () => '_musicInstrWatch';
export const musicInstrumentPitchTableName = () => '_musicInstrPitch';
// The arpeggio's phases (see arpTableLines in generateMusicChecks): where each range's phases start in the token table, how many it has, and
// the tokens of ARPEGGIO_PHASE_SEQUENCES one after another (bit 0: the base minus the interval, bit 1: an octave up, bit 2: an octave down).
export const musicArpStartTableName = () => '_musicArpStart';
export const musicArpLengthTableName = () => '_musicArpLen';
export const musicArpTokenTableName = () => '_musicArpTokens';
export const arpTokenByte = (token) => (token.endsWith('A') ? 1 : 0) | (token[0] === 'U' ? 2 : 0) | (token[0] === 'D' ? 4 : 0);
export const musicInstrumentArpSpeedTableName = () => '_musicInstrArpSpeed';
export const musicInstrumentArpIntervalTableName = () => '_musicInstrArpInterval';
// One entry per position in a song's  sequence (see resolveProjectMusic)
// - the page that channel's data starts at for whichever pattern plays at
// that position, so a repeated pattern's page only has to be looked up
// again, not re-stored. Only generated/read at all once there's more than
// one position/song to actually dispatch between (see the multiSeq/multiSong
// comments in generateMusicChecks) - songIndex is omitted for the common
// single-song case, reproducing the exact table name (and so the exact
// compiled output) a project with only one song has always used.
export const musicSeqTableName = (channel, songIndex) =>
  songIndex === undefined ? `_musicCh${channel}Seq` : `_musicCh${channel}Song${songIndex}Seq`;
// Parallel to musicSeqTableName above, same one-entry-per-sequence-position
// shape and same single-song/multi-song naming split - how many MORE times
// (beyond the one about to start) that position's  pattern repeats before
// the sequence actually moves on (see musicSeqRepeatVarName). Only
// generated/read at all once music.hasRepeats is true. ONE shared table (not
// per-channel) - see musicSeqRepeatVarName's  comment for why the packed
// byte it stores doesn't need to vary by channel.
export const musicSeqRepeatTableName = (songIndex) =>
  songIndex === undefined ? '_musicSeqRep' : `_musicSong${songIndex}SeqRep`;

// Prototype alternative to the per-song musicSeqTableName/
// musicSeqRepeatTableName split above, only used once
// music.combinedSeqTables is true (see resolveProjectMusic - gated on the
// combined table actually fitting in MAX_DATA_TABLE_VALUES). Every song's
// sequenceStartPage/sequenceRepeatPacked array is concatenated back to
// back into ONE table (per channel, for Seq; project-wide, for SeqRep, same
// "not per-channel" reasoning as musicSeqRepeatTableName itself) instead of
// one small table per song - see musicSongSeqOffsetTableName for how a
// specific song's  slice within it is found. Collapses the O(songs)
// "if songIndexVar <> X then goto next" dispatch chain generateMusicChecks
// used to need at every page/repeat lookup down to a single indexed table
// read, at the cost of one small per-song offset table shared by both.
export const musicCombinedSeqTableName = (channel) => `_musicCh${channel}SeqAll`;
export const musicCombinedSeqRepeatTableName = () => '_musicSeqRepAll';
// The second repeat tables, of channels 2 and 3 (see sequenceRepeatPackedB in resolveProjectMusic), and with songs whose channels' lists differ
// in length, each channel's list's length in every song (see seqLenPerChannel).
export const repeatTableB = (name) => `${name}B`;
export const musicSeqLenTableName = (channel) => `_musicCh${channel}SeqLen`;
// One entry per song (in songIndex order) - that song's  start offset
// within EVERY combined table above (musicCombinedSeqTableName for each
// channel, and musicCombinedSeqRepeatTableName) - all built by concatenating
// the same per-song arrays in the same songIndex order, so one offset table
// locates a song's  slice in all of them at once. Read once per
// pattern-transition dispatch point (not once per song), then just added to
// seqPosVar to get the final index - see generateMusicChecks'
// combinedSeqIndexLines.
export const musicSongSeqOffsetTableName = () => '_musicSongSeqOffset';

// Name of the subroutine (see buildMusicPlayResetBody/RUN_ONCE_EDGE_RESET_NAME's
// comment in bbasic.js for the identical reasoning) a "Play song" call
// gosubs into, instead of each inlining its  full copy of the per-channel
// reset - a project with more than one "Play song" block used to duplicate
// this whole block once per call site, which on an already content-heavy
// project was enough by itself to push bank space that had otherwise fit
// into overflowing (confirmed directly: a project that compiled fine with
// one "Play song" block failed with two, referencing the exact same song,
// content otherwise unchanged). Registered into Blockly.BBasic.subroutines
// by bbasic.js's init() (see its  RUN_ONCE_EDGE_RESET_NAME registration,
// right next to this one) so it's relocatable exactly like a user-defined
// subroutine, rather than only ever inline at each call site.
//
// Only used when the project references exactly ONE song (see
// registerMusicPlayResetSubroutine) - once there's more than one, EACH
// song needs its  dedicated reset (see musicPlaySongResetName below)
// since which song a "Play song" block starts is no longer always the same
// one, so there's nothing left to usefully share under one name.
export const MUSIC_PLAY_RESET_NAME = '_music_play_reset';

// Per-song equivalent of MUSIC_PLAY_RESET_NAME above, used once a project
// references more than one song - every included song gets its reset
// subroutine (always, regardless of how many "Play song" blocks target it),
// since a shared name no longer makes sense when different call sites can
// target different songs.
export const musicPlaySongResetName = (songIndex) => `_music_play_song${songIndex}_reset`;

// Subroutine "Play song by ID" (see blocks/music.js) gosubs into once a
// project has more than one song - an if-chain comparing the runtime ID
// (written into musicPlayByIdArgVarName's  scratch var by the call site,
// since bB subroutines don't take parameters) against each included song's
// literal storage ID, gosub-ing into that song's
// musicPlaySongResetName subroutine (reusing it, not duplicating its body)
// and returning. No match silently falls through and returns - a no-op,
// rather than erroring, the same leniency subroutine_call's  stale-value
// fallback already uses elsewhere.
export const MUSIC_PLAY_BY_ID_NAME = '_music_play_by_id';
export const musicPlayByIdArgVarName = () => 'musicPlayByIdArg';
// Where the call site puts the song for the dispatch: a temporary byte, read before anything else runs (a bank switch keeps it: it uses
// temp7), so no variable is kept for it.
export const MUSIC_PLAY_BY_ID_ARG = 'temp1';
// Which song is currently active (that song's  0-based songIndex, see
// resolveProjectMusic) - set by every song's  reset subroutine. Only
// read back at the (relatively rare) moment a channel's sequence position
// advances, to pick which song's  Seq table (see musicSeqTableName) to
// consult - see generateMusicChecks'  seqTableLookup comment.
export const musicSongIndexVarName = () => 'musicSongIndex';
// Snapshots musicSongIndexVarName's  value at the exact moment a song
// naturally finishes (see generateMusicChecks'  finishCheck, right
// alongside where it sets musicJustStoppedBit) - lets music_song_stopped_by_
// id, by name and by ID (see its generators below), tell WHICH song just
// stopped apart from "a song, some song, stopped", without needing a
// dedicated pooled bit per watched song the way music_sequence_chip_
// finished_by_id does (that system exists because MULTIPLE chip-finished
// watches can be genuinely simultaneous/overlapping; only one song is ever
// playing - and so ever stopping - at a time, so one shared "which song"
// byte is enough. Stays correctly matched to musicJustStoppedBit even if
// left unconsumed for a while - see the two generators'  comments - a
// later real stop always overwrites both together. Only reserved once the
// project actually has a music_song_stopped_by_id block AND more
// than one song (see usesFilteredSongStopped/multiSong in
// reserveMusicDevVars) - a single-song project has nothing to distinguish.
export const musicJustStoppedSongVarName = () => 'musicJustStoppedSong';
// Current song's  sequence.length - replaces the literal constant the
// single-song version of generateMusicChecks' wrap check still uses
// directly, since that number now varies by whichever song is playing. Set
// by every song's  reset subroutine.
export const musicSeqLenVarName = () => 'musicSeqLen';
