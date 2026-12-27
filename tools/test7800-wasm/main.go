// The preview emulator's second Atari 7800 backend: jetsetilly's test7800
// (https://github.com/jetsetilly/test7800, GPL v3) compiled to WebAssembly,
// without its window (ebiten) or debugger. public/js/test7800-worker.js runs it
// and speaks the page's emulator messages (public/index.html); this file only
// gives it a console to drive:
//
//	test7800.load(bytes, mapper, bios)   a new console with the ROM in it; returns "" or the reason it failed
//	test7800.clear()                     no ROM: the console is switched off
//	test7800.stepFrame(draw)             one frame; posts the picture (if draw) and the sound
//	test7800.input(port, action, down)   port "left", "right" or "panel"; action a gui.Action name (see actions)
//	test7800.peek(addresses)             the bytes the CPU sees there, without side effects
//	test7800.setControllers(left, right) what the program reads in each port: "paddle", "driving", "trakball", "stmouse",
//	                                     "amigamouse", "keypad" or a joystick for anything else (see controllers.go)
//	test7800.pointer(x, y, dx, dy, buttons)  the mouse over the picture, which drives those (the JS7800 worker's 'pointer' message)
//	test7800.keypad(port, key, down)     a keypad's key ("1" to "9", "*", "0", "#") held or let go; port 0 or 1
//	test7800.setAtariVox(on)             an AtariVox in the right port (its chip and memory are the worker's: t78VoxWrite, t78VoxRead)
//	test7800.cycle()                     the controllers' clock, in CPU cycles (-1 with none plugged in), for the AtariVox
//	test7800.setDebug(on, idle)          count the CPU's time each frame for the debug info; idle the program's waits for the
//	                                     screen, [from, to, from, to ...] (addresses), which do not count as its work
//	test7800.debugInfo()                 the last frame's: {pc, a, x, y, s, flags, scanlines, cpuCycles, busyCycles, dmaCycles, frame}
//
// and calls back into the worker: t78PostFrame(width, height, rgba), t78PostAudio(frequency, float32 bytes),
// t78PostCrash(frame, pc, s, background, memory), t78VoxWrite(register, value, cycle) and t78VoxRead() (the AtariVox's lines,
// SWCHA bits 3 to 0) and t78Ready().
//
// Build: see README.md.
//
// Copyright (C) the VCS Game Maker contributors. This file is built into one
// program with test7800, so it is under the same license: the GNU General
// Public License, version 3 or (at your option) any later version.
package main

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"math/rand/v2"
	"syscall/js"

	"github.com/jetsetilly/test7800/gui"
	"github.com/jetsetilly/test7800/hardware"
	"github.com/jetsetilly/test7800/hardware/memory"
	"github.com/jetsetilly/test7800/hardware/memory/external"
	"github.com/jetsetilly/test7800/hardware/spec"
)

// The context test7800's hardware asks its questions of (the debugger's, cut down to what a preview needs).
type context struct {
	spec  string
	rand  *rand.Rand
	audio bool
}

func (ctx *context) AllowLogging() bool { return false }
func (ctx *context) IsAtari7800() bool  { return true }
func (ctx *context) Break(e error)      {}
func (ctx *context) UseOverlay() bool   { return false }
func (ctx *context) Quadtari() bool     { return false }
func (ctx *context) UseAudio() bool     { return ctx.audio }
func (ctx *context) UseStereo() bool    { return false }

// The rate the TIA gives its samples at when none is asked for (the TIA's rate, about 31.4 kHz).
func (ctx *context) SampleRate() (int, bool) { return 0, false }

// The whole of the lines MARIA can draw (16 to 258 on NTSC), so nothing a program draws is cut off.
func (ctx *context) Overscan() string { return "FULL" }

func (ctx *context) Spec() spec.Spec {
	if ctx.spec == "PAL" {
		return spec.PAL
	}
	return spec.NTSC
}

func (ctx *context) Rand8Bit() uint8   { return uint8(ctx.rand.IntN(255)) }
func (ctx *context) Rand16Bit() uint16 { return uint16(ctx.rand.IntN(65535)) }
func (ctx *context) RandN(n int) int   { return ctx.rand.IntN(n) }

type emulator struct {
	ctx      *context
	channels *gui.Channels
	con      *hardware.Console
	audio    gui.AudioReader
	freq     int
	audioBuf []uint8
	frames   int
	crashed  bool
	// What the program reads in each port (setControllers), and the controllers of controllers.go plugged in for it (nil: none).
	controllers [2]string
	atariVox    bool
	bus         *controllerBus
	// The debug info: whether it counts, the waits for the screen ([from, to) pairs), and the last frame's counts in MARIA's
	// clocks.
	debug     bool
	idle      [][2]uint16
	busyClock int
	dmaClock  int
}

// The players' inputs apart: the left stick takes what comes from position 0, the right one from position 1.
var inputSources = []gui.InputSource{{Type: gui.InputKeyboard, Position: 0}, {Type: gui.InputKeyboard, Position: 1}}

var emu = &emulator{}

func console(level string, message string) {
	js.Global().Get("console").Call(level, "test7800-wasm: "+message)
}

// A console with the ROM in it, switched on. mapper is one of test7800's: "AUTO" (from the .a78 header, a headerless ROM flat),
// "A78", "ELF", "SN" or "EAGLE". bios: run the console's BIOS (its start-up and the cartridge check) before the program.
func (e *emulator) load(data []uint8, mapper string, bios bool) error {
	e.clear()
	loader, err := external.FingerprintBlob("rom.a78", data, mapper)
	if err != nil {
		return err
	}
	e.ctx = &context{spec: loader.Spec(), rand: rand.New(rand.NewPCG(0, 0)), audio: true}
	e.channels = gui.NewChannels()
	e.con = hardware.Create(e.ctx, e.channels.Debugger())
	// (The page paces the frames: see the limiter patch in patches/.)
	e.con.SetUnlimited()
	e.con.SetPlayers(inputSources)
	select {
	case setup := <-e.channels.AudioSetup:
		e.audio = setup.Read
		e.freq = setup.Freq
	default:
	}
	if err := e.con.Insert(loader); err != nil {
		e.con = nil
		return err
	}
	e.bus = nil
	e.plugControllers()
	reset := loader.ResetProcedure()
	if err := e.con.Reset(true, func() bool { return bios && !reset.BypassBIOS }); err != nil {
		e.con = nil
		return err
	}
	e.frames = 0
	e.crashed = false
	return nil
}

func (e *emulator) clear() {
	if e.con != nil {
		e.con.End()
	}
	e.con = nil
	e.audio = nil
}

// One frame: the console runs until MARIA starts the next.
func (e *emulator) stepFrame(draw bool) {
	if e.con == nil {
		return
	}
	if e.bus != nil {
		e.bus.startFrame()
	}
	frame := e.con.MARIA.Coords.Frame
	dma := e.con.DMAClocks
	busy := 0
	for e.con.MARIA.Coords.Frame == frame {
		pc := e.con.MC.PC.Address()
		before := e.con.CPUClocks
		if err := e.con.Step(); err != nil {
			console("error", "stopped: "+err.Error())
			e.clear()
			return
		}
		if e.debug && !e.waiting(pc) {
			busy += e.con.CPUClocks - before
		}
	}
	e.busyClock = busy
	e.dmaClock = e.con.DMAClocks - dma
	e.frames++
	select {
	case image := <-e.channels.SetImage:
		if draw && image.Main != nil {
			b := image.Main.Bounds()
			pixels := js.Global().Get("Uint8Array").New(len(image.Main.Pix))
			js.CopyBytesToJS(pixels, image.Main.Pix)
			js.Global().Call("t78PostFrame", b.Dx(), b.Dy(), pixels)
		}
	default:
	}
	e.postAudio()
	e.postCrash()
}

// The TIA's samples (with the cartridge's POKEYs mixed in), 16-bit little-endian, the same value twice (left, right), as mono floats.
func (e *emulator) postAudio() {
	if e.audio == nil {
		return
	}
	if cap(e.audioBuf) < 8192 {
		e.audioBuf = make([]uint8, 8192)
	}
	n, _ := e.audio.Read(e.audioBuf[:8192])
	count := n / 4
	if count == 0 {
		return
	}
	out := make([]uint8, count*4)
	for i := 0; i < count; i++ {
		v := int16(binary.LittleEndian.Uint16(e.audioBuf[i*4:]))
		binary.LittleEndian.PutUint32(out[i*4:], math.Float32bits(float32(v)/32768))
	}
	bytes := js.Global().Get("Uint8Array").New(len(out))
	js.CopyBytesToJS(bytes, out)
	js.Global().Call("t78PostAudio", e.freq, bytes)
}

// Whether the program is in one of its waits for the screen at pc (7800basic's drawscreen and drawwait loops, from the build's
// symbols): time there is free time, not the program's work.
func (e *emulator) waiting(pc uint16) bool {
	for _, r := range e.idle {
		if pc >= r[0] && pc < r[1] {
			return true
		}
	}
	return false
}

// The registers, the program counter, the lines of a frame and the last frame's CPU cycles (all, the program's, MARIA's DMA), as
// the JS7800 worker's debug message has them.
func (e *emulator) debugInfo() map[string]any {
	lines := e.con.MARIA.Spec.AbsoluteBottom
	return map[string]any{
		"pc": int(e.con.MC.PC.Address()), "a": int(e.con.MC.A.Value()), "x": int(e.con.MC.X.Value()), "y": int(e.con.MC.Y.Value()),
		"s": int(e.con.MC.SP.Address() & 0xff), "flags": int(e.con.MC.Status.Value()),
		"scanlines": lines, "cpuCycles": int(math.Round(float64(lines*spec.ClksScanline) / 4)),
		"busyCycles": int(math.Round(float64(e.busyClock) / 4)), "dmaCycles": int(math.Round(float64(e.dmaClock) / 4)),
		"frame": e.frames,
	}
}

func (e *emulator) peekOne(address uint16) uint8 {
	idx, area := e.con.Mem.MapAddress(address, true)
	if area == nil {
		return 0
	}
	v, err := memory.Read(area, idx)
	if err != nil {
		return 0
	}
	return v
}

// Once, the first frame the CPU is jammed (a KIL opcode: 7800basic's crash screens end on one), as the JS7800 worker posts it.
func (e *emulator) postCrash() {
	if e.con == nil || e.crashed || !e.con.MC.Killed {
		return
	}
	e.crashed = true
	mem := make([]uint8, 0x10000)
	for _, r := range [][2]int{{0x40, 0x100}, {0x140, 0x200}, {0x1800, 0x2800}, {0x4000, 0x10000}} {
		for a := r[0]; a < r[1]; a++ {
			mem[a] = e.peekOne(uint16(a))
		}
	}
	bytes := js.Global().Get("Uint8Array").New(len(mem))
	js.CopyBytesToJS(bytes, mem)
	js.Global().Call("t78PostCrash", e.frames, int(e.con.MC.PC.Address()), int(e.con.MC.SP.Address()&0xff),
		int(e.peekOne(0x20)), bytes)
}

var actions = map[string]gui.Action{
	"select": gui.Select, "reset": gui.Start, "pause": gui.Pause, "leftPro": gui.P0Pro, "rightPro": gui.P1Pro,
	"left": gui.StickLeft, "up": gui.StickUp, "right": gui.StickRight, "down": gui.StickDown,
	"fire": gui.StickButtonA, "fire2": gui.StickButtonB,
}

func (e *emulator) input(port string, action string, down bool) {
	if e.con == nil {
		return
	}
	a, ok := actions[action]
	if !ok {
		return
	}
	inp := gui.Input{Action: a, Data: down, Port: gui.Players, Source: gui.InputSource{Type: gui.InputKeyboard}}
	switch port {
	case "panel":
		inp.Port = gui.Panel
	case "right":
		inp.Source.Position = 1
	}
	select {
	case e.channels.UserInput <- inp:
	default:
		console("warn", "input dropped: "+action)
	}
}

// A panic in a callback would end the Go program and every call after it; the worker hears of it and starts a new one.
func safeFunc(name string, fn func(args []js.Value) any) js.Func {
	return js.FuncOf(func(this js.Value, args []js.Value) (result any) {
		defer func() {
			if r := recover(); r != nil {
				console("error", fmt.Sprintf("%s panicked: %v", name, r))
				js.Global().Call("t78Crashed", fmt.Sprintf("%s: %v", name, r))
				result = nil
			}
		}()
		return fn(args)
	})
}

func main() {
	api := js.Global().Get("Object").New()
	api.Set("load", safeFunc("load", func(args []js.Value) any {
		data := make([]uint8, args[0].Get("length").Int())
		js.CopyBytesToGo(data, args[0])
		mapper := "AUTO"
		if len(args) > 1 && args[1].Type() == js.TypeString {
			mapper = args[1].String()
		}
		bios := len(args) > 2 && args[2].Truthy()
		if err := emu.load(data, mapper, bios); err != nil {
			if errors.Is(err, external.UnrecognisedData) {
				return "the ROM is not one test7800 recognises"
			}
			return err.Error()
		}
		return ""
	}))
	api.Set("clear", safeFunc("clear", func(args []js.Value) any {
		emu.clear()
		return nil
	}))
	api.Set("stepFrame", safeFunc("stepFrame", func(args []js.Value) any {
		emu.stepFrame(len(args) == 0 || args[0].Truthy())
		return nil
	}))
	api.Set("input", safeFunc("input", func(args []js.Value) any {
		emu.input(args[0].String(), args[1].String(), args[2].Truthy())
		return nil
	}))
	api.Set("peek", safeFunc("peek", func(args []js.Value) any {
		out := js.Global().Get("Array").New()
		if emu.con == nil {
			return out
		}
		for i := 0; i < args[0].Length(); i++ {
			out.Call("push", int(emu.peekOne(uint16(args[0].Index(i).Int()))))
		}
		return out
	}))
	api.Set("isRunning", safeFunc("isRunning", func(args []js.Value) any {
		return emu.con != nil
	}))
	api.Set("setControllers", safeFunc("setControllers", func(args []js.Value) any {
		for i := 0; i < 2; i++ {
			emu.controllers[i] = ""
			if i < len(args) && args[i].Type() == js.TypeString {
				emu.controllers[i] = args[i].String()
			}
		}
		emu.plugControllers()
		return nil
	}))
	api.Set("keypad", safeFunc("keypad", func(args []js.Value) any {
		emu.keypad(args[0].Int(), args[1].String(), args[2].Truthy())
		return nil
	}))
	api.Set("setAtariVox", safeFunc("setAtariVox", func(args []js.Value) any {
		if on := args[0].Truthy(); on != emu.atariVox {
			emu.atariVox = on
			emu.plugControllers()
		}
		return nil
	}))
	api.Set("cycle", safeFunc("cycle", func(args []js.Value) any {
		return emu.cycle()
	}))
	api.Set("pointer", safeFunc("pointer", func(args []js.Value) any {
		if emu.bus != nil {
			emu.bus.move(args[0].Float(), args[1].Float(), args[2].Float(), args[3].Float(), args[4].Int())
		}
		return nil
	}))
	api.Set("setDebug", safeFunc("setDebug", func(args []js.Value) any {
		emu.debug = args[0].Truthy()
		emu.idle = emu.idle[:0]
		if len(args) > 1 && args[1].Type() == js.TypeObject {
			for i := 0; i+1 < args[1].Length(); i += 2 {
				emu.idle = append(emu.idle, [2]uint16{uint16(args[1].Index(i).Int()), uint16(args[1].Index(i + 1).Int())})
			}
		}
		return nil
	}))
	api.Set("debugInfo", safeFunc("debugInfo", func(args []js.Value) any {
		if emu.con == nil {
			return nil
		}
		return js.ValueOf(emu.debugInfo())
	}))
	js.Global().Set("test7800", api)
	js.Global().Call("t78Ready")
	select {}
}
