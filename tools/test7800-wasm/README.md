# test7800-wasm

Builds the app's second Atari 7800 preview emulator: [github.com/jetsetilly/test7800](https://github.com/jetsetilly/test7800)
(GPL v3, `vendor/github.com/jetsetilly/test7800/COPYING`), its console without the window (ebiten) or the debugger,
compiled to WebAssembly. `public/js/test7800-worker.js` (built from `worker-entry.js` by `build.js`, `npm run build:test7800`,
with the AtariVox of `tools/stellerator/atarivox.js`; committed like the other workers) runs it and speaks the page's
emulator messages; the Emulator
Settings' Emulator choice for 7800 projects (`backend7800`) picks it over JS7800. Like `tools/gopher2600-wasm`, the
output (`public/js/test7800.wasm`) is kept in the repository and is not built by `npm run build`.

`vendor/` is test7800 master d489a81 (2026-11-03, v0.9.1), taken 2026-12-24, with two local patches in `patches/`
(reapply after a new vendoring with `git apply -p1 tools/test7800-wasm/patches/*.patch` from the root of the
repository):

- `0001-console-set-unlimited.patch`: `Console.SetUnlimited()`. test7800 paces itself: MARIA waits on the frame
  limiter at the end of every frame (a ticker, 60 a second). In the worker the page sends a tick each display refresh
  and the worker runs the frames that are due, so a wait would only hold the worker up. The method makes the wait
  return at once.
- `0002-console-plug-and-clocks.patch`: `Console.Plug(port, controller)`, which puts a controller of the wrapper's in a
  player port (test7800 keeps its ports to itself), and `Console.CPUClocks` and `Console.DMAClocks`, the time the CPU
  has run instructions and the time MARIA has held it for DMA, in MARIA's clocks, for the debug info.

What `main.go` gives the worker: a console made for each ROM (the .a78 header's TV standard, controllers, POKEYs,
cartridge RAM and save devices, as test7800's debugger reads them), the picture of each frame (all the lines MARIA can
draw, 320 by 242 on NTSC), the sound (the TIA's with the POKEYs mixed in, at the TIA's rate of about 31.4 kHz), the
joysticks and the console's switches, a peek for the tests, the crash report and the debug info the JS7800 worker sends
(the registers, the lines of a frame, the CPU's busy cycles but for the program's waits for the screen, MARIA's DMA
cycles), and in `controllers.go` the paddles, driving controllers, trak-balls and mice that the mouse over the picture
drives, as the JS7800 worker has them (test7800's paddle moves by steps, not to where the mouse is, and its trak-ball
steps at any read of the RIOT, which 7800basic's loops miss steps of; there is no driving controller or mouse), the
keypads (the rows the program drives low on SWCHA, seen on the bus, and a held key's column low on INPT0, INPT1, INPT4 or
INPT2, INPT3, INPT5) and the AtariVox in the right port (the worker's speech chip and memory hear of each SWCHA and CTLSWA
write with its cycle, t78VoxWrite, and give back their READY and data lines; the speech comes out as the other workers'
auxaudio). The cartridge
type is test7800's mapper option (AUTO, A78, ELF, SN, EAGLE); with Run the BIOS on, the console's BIOS (test7800 has
the NTSC and PAL ones built in) runs before the game, as on a console.

## Rebuilding

```bash
git clone https://github.com/jetsetilly/test7800.git C:/tmp/test7800-src   # or point go.mod's replace line at a clone
cd tools/test7800-wasm
go mod tidy
go mod vendor
(cd ../.. && git apply -p1 tools/test7800-wasm/patches/*.patch)
GOOS=js GOARCH=wasm go build -mod=vendor -pgo=auto \
  -gcflags='github.com/jetsetilly/test7800/...=-c 3 -wb=false -l -l -l -l' -gcflags='main=-l -l -l -l' \
  -ldflags="-s -w" -o ../../public/js/test7800.wasm .
cd ../.. && npm run build:test7800   # the worker, after a change to worker-entry.js
```

`default.pgo` is test7800's profile (from its repository), used by `-pgo=auto`. The flags are the ones test7800
uses (its `wasm/webserve.sh`) but `-B`: bounds checks are kept, so a fault in the emulator stops it with an error the worker
reports, not with wrong memory. `public/js/wasm_exec.js` (shared with gopher2600) matches Go 1.27.

Test: `node tests/test7800/ramwatch.cjs rom.a78 rom.sym names [from] [to] [every]` (see its header; CONTROLLERS and POINTER
as `tests/js7800/ramwatch.cjs` has them, the keypad keys k0.1 ... k1.#, AVOX=1 an AtariVox, DEBUG=1 the debug message).
