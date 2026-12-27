// Paddles, driving controllers, trak-balls and mice, driven by the mouse over the picture, keypads and the AtariVox, as the
// JS7800 worker has them (tools/js7800/worker-entry.js) and as 7800basic reads them (its std_routines.asm):
//
//	paddles: the capacitor of paddle A (B) of the left port charges on INPT0 (INPT1), of the right port on INPT2 (INPT3), from
//	  the moment the program stops dumping it (VBLANK bit 7 off); 7800basic counts the time it takes in INTIM's 64-cycle steps
//	  (about 160 when charged by its first read, 0 when not charged by the end). Paddle A follows the mouse across (right:
//	  charged soonest, the largest number), paddle B the mouse down. Their buttons are the left port's SWCHA bits 7 and 6 (the
//	  right port's 3 and 2), 0 while held: the left mouse button holds paddle A's, the right one paddle B's.
//	driving controller: a 2-bit Gray code on SWCHA bits 5 and 4 (the right port's 1 and 0), a step for each 4 pixels across;
//	trak-ball: X on bits 5 and 4 (bit 4 the way, bit 5 changing at each step), Y on bits 7 and 6 (bit 6 the way);
//	ST mouse: the 2-bit Gray codes of X (bits 5, 4) and Y (bits 7, 6); Amiga mouse: the same lines in another order.
//
// A trak-ball and a mouse take a step for each pixel across and each 2 lines down. The steps reach the lines one a read of
// SWCHA, and one each stepCycles at most, so every step is seen (two at once would turn a 2-bit code back to where it was);
// and only while 7800basic reads that port: each of its reads of paddles, trak-balls and the mouse routine starts by setting
// the RIOT's timer (SETTIM64T, the only writer of TIM64T), the right port's before the left's, so the timer writes of a frame
// tell which port is being read. The left mouse button (or the port's Fire key) is the fire line (pin 6, INPT4 or INPT5) of the
// driving controller, the trak-ball and the mouse; a mouse's right button is on pin 9 (INPT1 or INPT3, 0 while it is held):
// 7800basic reads it as the program's Fire and the left button as Fire 2.
//
// A keypad: its keys are the keypad bindings of the key mapping for that port (the worker's keypad call). 7800basic scans a
// keypad a row a frame: it drives the row low on SWCHA (the left port's bits 4 to 7 are the rows 1 2 3, 4 5 6, 7 8 9 and * 0 #,
// the right port's bits 0 to 3), and a held key of a low row pulls its column low: INPT0, INPT1 and INPT4 (the right port's
// INPT2, INPT3 and INPT5) are the left, middle and right column. What the RIOT drives on SWCHA: the program's last writes to
// SWCHA (its output register) and CTLSWA (which lines are outputs; an input line is not driven, so reads 1), seen on the bus.
//
// The AtariVox (the right port): the speech chip and its memory are tools/stellerator/atarivox.js in the worker, as the JS7800
// worker has them; this side tells it each write of SWCHA and CTLSWA with its cycle (t78VoxWrite) and puts what it drives back
// on the port's lines: READY on bit 1, the memory's data line on bit 2.
//
// test7800 comes with a paddle and a trak-ball (hardware/peripherals), but its paddle moves by steps and its trak-ball
// steps at any read of the RIOT (the timer's too), which 7800basic's loops would miss steps of; these take their place.
//
// Copyright (C) the VCS Game Maker contributors. GNU General Public License, version 3 or (at your option) any later version.
package main

import (
	"math"
	"syscall/js"

	"github.com/jetsetilly/test7800/gui"
	"github.com/jetsetilly/test7800/hardware"
	"github.com/jetsetilly/test7800/hardware/peripherals"
	"github.com/jetsetilly/test7800/hardware/riot"
	"github.com/jetsetilly/test7800/hardware/tia"
)

const (
	kindJoystick = iota
	kindPaddle
	kindDriving
	kindTrakball
	kindSTMouse
	kindAmigaMouse
	kindKeypad
	kindAtariVox
)

var controllerKinds = map[string]int{
	"paddle": kindPaddle, "driving": kindDriving, "trakball": kindTrakball, "stmouse": kindSTMouse, "amigamouse": kindAmigaMouse,
	"keypad": kindKeypad,
}

// The keys of a keypad, by their name (as the key mapping has them), in the order of its rows.
var keypadKeys = map[string]uint{"1": 0, "2": 1, "3": 2, "4": 3, "5": 4, "6": 5, "7": 6, "8": 7, "9": 8, "*": 9, "0": 10, "#": 11}

// In CPU cycles (the RIOT's clock, as 7800basic counts them).
const (
	potRangeCycles = 161 * 64
	potMinCycles   = 100
	stepCycles     = 128
	timerGapCycles = 200
	// The RIOT's SWCHA and CTLSWA, and its TIM64T (and the mirror at $286).
	addressSWCHA   = 0x280
	addressCTLSWA  = 0x281
	addressTIM64T  = 0x296
	addressTIM64T2 = 0x286
)

// The +1 order of a 2-bit Gray code, as 7800basic's rotationalcompare counts it (old 00, new 10: +1).
var gray = [4]uint8{0, 2, 3, 1}

type axis struct {
	target, at int
	last       int64
	way        uint8
	carry      float64
}

// A step toward where the mouse took the axis, when the last was stepCycles ago or more (whether it took one); its way (1 for
// +1) is the trak-ball's direction line, which changes only with a step.
func (a *axis) step(cycle int64) bool {
	if a.at == a.target || cycle-a.last < stepCycles {
		return false
	}
	if a.target > a.at {
		a.way = 1
		a.at++
	} else {
		a.way = 0
		a.at--
	}
	a.last = cycle
	return true
}

// Where the mouse is over the picture (0 to 1 across and down) and its buttons; kept from console to console, as the JS7800
// worker keeps it. It starts in the middle.
type pointerState struct {
	x, y        float64
	left, right bool
}

var pointer = &pointerState{x: 0.5, y: 0.5}

// What the two ports share: the console, the mouse, the clock, the bus accesses seen and the ports read this frame.
type controllerBus struct {
	con     *hardware.Console
	ports   [2]*mousePort
	pointer *pointerState
	// The CPU's cycles at the RIOT's rate, in sixths (a peripheral ticks every 2 of MARIA's clocks: 3 sixths of a cycle at
	// 1.79MHz, 2 when the CPU is slowed for the TIA or the RIOT).
	sixths int64
	cycle  int64
	// The bus access the last tick saw, and whether this tick's is a new read of SWCHA, or a new write of SWCHA or CTLSWA.
	lastAddress uint16
	lastWrite   bool
	swchaRead   bool
	portWrite   bool
	// The program's last writes to SWCHA and CTLSWA (0 after a reset).
	dra, ctlswa uint8
	// The ports read in turn this frame (their indexes, the right port first), the one being read (its place in that list, -1
	// before the first) and the cycle of the last timer write (writes close together are one setting).
	order     []int
	at        int
	lastTimer int64
	// The cycle the paddles' capacitors stopped being dumped (-1 while they are).
	released int64
}

func (b *controllerBus) startFrame() {
	if vox := b.ports[1]; vox != nil && vox.kind == kindAtariVox {
		vox.voxRead()
	}
	b.order = b.order[:0]
	for _, index := range []int{1, 0} {
		if p := b.ports[index]; p != nil && p.kind != kindKeypad && p.kind != kindAtariVox {
			b.order = append(b.order, index)
		}
	}
	b.at = -1
	b.lastTimer = math.MinInt64 / 2
}

// The tick's clock, VBLANK's dump of the capacitors, and the bus access the CPU made (a read of SWCHA, a write of TIM64T).
func (b *controllerBus) advance() {
	if b.con.Mem.IsSlowAddressBus() {
		b.sixths += 2
	} else {
		b.sixths += 3
	}
	b.cycle = b.sixths / 6
	if b.con.TIA.Grounded() {
		b.released = -1
	} else if b.released < 0 {
		b.released = b.cycle
	}
	address, write := b.con.Mem.LastCPUAddress, b.con.Mem.LastCPUWrite
	b.swchaRead, b.portWrite = false, false
	if address != b.lastAddress || write != b.lastWrite {
		b.lastAddress, b.lastWrite = address, write
		switch {
		case !write && address == addressSWCHA:
			b.swchaRead = true
		case write && (address == addressSWCHA || address == addressCTLSWA):
			b.portWrite = true
			if address == addressSWCHA {
				b.dra = b.con.Mem.LastCPUData
			} else {
				b.ctlswa = b.con.Mem.LastCPUData
			}
			if vox := b.ports[1]; vox != nil && vox.kind == kindAtariVox {
				vox.voxWrite(int(address-addressSWCHA), b.con.Mem.LastCPUData, b.cycle)
			}
		case write && (address == addressTIM64T || address == addressTIM64T2):
			if b.cycle-b.lastTimer > timerGapCycles {
				b.at++
			}
			b.lastTimer = b.cycle
		}
	}
}

func (b *controllerBus) reading(index int) bool {
	return b.at >= 0 && b.at < len(b.order) && b.order[b.at] == index
}

// The mouse moved: the steps of the driving controllers, trak-balls and mice, and the buttons.
func (b *controllerBus) move(x, y, dx, dy float64, buttons int) {
	b.pointer.x, b.pointer.y = x, y
	b.pointer.left = buttons&1 != 0
	b.pointer.right = buttons&2 != 0
	for _, p := range b.ports {
		if p == nil || p.kind == kindKeypad || p.kind == kindAtariVox {
			continue
		}
		p.dirty = true
		if p.kind == kindPaddle {
			p.potNeeds()
			continue
		}
		per := 1.0
		if p.kind == kindDriving {
			per = 4
		}
		p.x.carry += dx / per
		p.y.carry += dy / 2
		sx, sy := math.Trunc(p.x.carry), math.Trunc(p.y.carry)
		p.x.carry -= sx
		p.y.carry -= sy
		p.x.target += int(sx)
		p.y.target += int(sy)
	}
}

// A port with one of the controllers above in it (test7800's peripheral interface: see hardware/input.go).
type mousePort struct {
	bus   *controllerBus
	index int
	kind  int
	// Whether this port's tick moves the shared clock on (the first of the ports with one of these in it).
	primary bool
	x, y    axis
	// The port's Fire key (the fire line of a driving controller, trak-ball or mouse, as in JS7800).
	fire bool
	// A keypad's keys held (bit n the key n of keypadKeys).
	keys uint16
	// The AtariVox's lines (the port's four, as SWCHA bits 3 to 0).
	voxLines int
	// The cycles paddle A's and B's capacitors take to charge, for where the mouse is.
	needA, needB int64
	// Whether the lines are to be worked out again (a step, the mouse, a key), and what was last put on them, so a tick only
	// writes a change (-1: nothing yet).
	dirty    bool
	lines    int
	inptLow  int
	inptHigh int
	inptFire int
}

func potNeed(position float64) int64 {
	return potMinCycles + int64(math.Round((1-math.Max(0, math.Min(1, position)))*potRangeCycles))
}

func (p *mousePort) potNeeds() {
	p.needA, p.needB = potNeed(p.bus.pointer.x), potNeed(p.bus.pointer.y)
}

func (p *mousePort) IsAnalogue() bool   { return true }
func (p *mousePort) IsController() bool { return true }

func (p *mousePort) shift() uint8 {
	if p.index == 1 {
		return 0
	}
	return 4
}

// The port's INPT registers: its pin 5 and pin 9 lines (INPT0 and INPT1, the right port's INPT2 and INPT3) and its fire line.
func (p *mousePort) inpt() (tia.Register, tia.Register, tia.Register) {
	if p.index == 1 {
		return tia.INPT2, tia.INPT3, tia.INPT5
	}
	return tia.INPT0, tia.INPT1, tia.INPT4
}

func (p *mousePort) Reset() {
	p.x, p.y = axis{}, axis{}
	p.lines, p.inptLow, p.inptHigh, p.inptFire = -1, -1, -1, -1
	p.potNeeds()
	p.update()
}

// The lines go back to what nothing plugged in gives: SWCHA's nibble high, the pin 5 and 9 lines low, the fire line high.
func (p *mousePort) Unplug() {
	shift := p.shift()
	p.bus.con.RIOT.PortWrite(riot.SWCHA, 0x0f<<shift, ^(uint8(0x0f) << shift))
	low, high, fire := p.inpt()
	p.bus.con.TIA.PortWrite(low, 0x00, 0x7f)
	p.bus.con.TIA.PortWrite(high, 0x00, 0x7f)
	p.bus.con.TIA.PortWrite(fire, 0x80, 0x7f)
}

// The port's Fire key (the inputs of the right port come from position 1, see SetPlayers in main.go).
func (p *mousePort) Update(inp gui.Input) error {
	if inp.Source.Position != p.index || inp.Action != gui.StickButtonA {
		return nil
	}
	p.fire, _ = inp.Data.(bool)
	p.dirty = true
	return nil
}

// (A tick comes about 3.6 million times a second: it only works the lines out again when something moved them.)
func (p *mousePort) Tick() {
	b := p.bus
	if p.primary {
		b.advance()
	}
	if p.kind == kindPaddle {
		p.charge()
	} else if p.kind == kindKeypad {
		p.dirty = p.dirty || b.portWrite
	} else if b.swchaRead && b.reading(p.index) {
		x := p.x.step(b.cycle)
		y := p.y.step(b.cycle)
		p.dirty = p.dirty || x || y
	}
	if p.dirty {
		p.dirty = false
		p.update()
	}
}

// A paddle's INPT lines: bit 7 set once its capacitor has charged.
func (p *mousePort) charge() {
	b := p.bus
	low, high := 0, 0
	if b.released >= 0 {
		since := b.cycle - b.released
		if since >= p.needA {
			low = 0x80
		}
		if since >= p.needB {
			high = 0x80
		}
	}
	if low != p.inptLow || high != p.inptHigh {
		lowReg, highReg, _ := p.inpt()
		if low != p.inptLow {
			p.inptLow = low
			b.con.TIA.PortWrite(lowReg, uint8(low), 0x7f)
		}
		if high != p.inptHigh {
			p.inptHigh = high
			b.con.TIA.PortWrite(highReg, uint8(high), 0x7f)
		}
	}
}

// The four lines (as the left port's SWCHA bits 7 to 4, 1 when not pulled down), the fire line and the pin 5 and 9 lines (bit 7;
// -1 for a paddle, whose charge() has them; low for a driving controller and a trak-ball, which have no buttons there).
func (p *mousePort) state() (lines, low, high, fire int) {
	b := p.bus
	left, right := b.pointer.left, b.pointer.right
	low, high, fire = 0, 0, 0x80
	if p.kind != kindPaddle && (left || p.fire) {
		fire = 0
	}
	x, y := gray[p.x.at&3], gray[p.y.at&3]
	switch p.kind {
	case kindKeypad:
		lines = 0x0f
		out := ^b.ctlswa | b.dra
		rows := out >> 4
		if p.index == 1 {
			rows = out & 0x0f
		}
		var low3 [3]bool
		for row := uint(0); row < 4; row++ {
			if rows&(1<<row) != 0 {
				continue
			}
			for column := uint(0); column < 3; column++ {
				if p.keys&(1<<(row*3+column)) != 0 {
					low3[column] = true
				}
			}
		}
		level := func(isLow bool) int {
			if isLow {
				return 0
			}
			return 0x80
		}
		return lines, level(low3[0]), level(low3[1]), level(low3[2])
	case kindAtariVox:
		return p.voxLines, 0, 0, 0x80
	case kindPaddle:
		low, high = -1, -1
		lines = 0x0f
		if left {
			lines &^= 0x08
		}
		if right {
			lines &^= 0x04
		}
	case kindDriving:
		lines = 0x0c | int(x)
	case kindTrakball:
		lines = (p.y.at&1)<<3 | int(p.y.way)<<2 | (p.x.at&1)<<1 | int(p.x.way)
	case kindSTMouse:
		lines = int(y)<<2 | int(x)
	default:
		// (The Amiga mouse's lines, as 7800basic's amigatoataribits puts them back: bit 3 the X code's low bit, 2 the Y code's
		// low bit, 1 the X code's high bit, 0 the Y code's high bit.)
		lines = int(x&1)<<3 | int(y&1)<<2 | int(x&2) | int(y>>1)
	}
	if p.kind == kindSTMouse || p.kind == kindAmigaMouse {
		// Pin 5 is not grounded; pin 9 is the right button, low while it is held.
		low, high = 0x80, 0x80
		if right {
			high = 0
		}
	}
	return
}

func (p *mousePort) update() {
	lines, low, high, fire := p.state()
	con := p.bus.con
	if lines != p.lines {
		p.lines = lines
		shift := p.shift()
		con.RIOT.PortWrite(riot.SWCHA, uint8(lines)<<shift, ^(uint8(0x0f) << shift))
	}
	lowReg, highReg, fireReg := p.inpt()
	if low >= 0 && low != p.inptLow {
		p.inptLow = low
		con.TIA.PortWrite(lowReg, uint8(low), 0x7f)
	}
	if high >= 0 && high != p.inptHigh {
		p.inptHigh = high
		con.TIA.PortWrite(highReg, uint8(high), 0x7f)
	}
	if fire != p.inptFire {
		p.inptFire = fire
		con.TIA.PortWrite(fireReg, uint8(fire), 0x7f)
	}
}

// The program wrote SWCHA or CTLSWA (register 0 or 1) at the cycle: the AtariVox in the worker hears of it, and its lines may
// change.
func (p *mousePort) voxWrite(register int, value uint8, cycle int64) {
	p.setVoxLines(js.Global().Call("t78VoxWrite", register, int(value), float64(cycle)))
}

// The AtariVox's lines now (READY changes as the chip speaks, which the worker works out at the end of each frame).
func (p *mousePort) voxRead() {
	p.setVoxLines(js.Global().Call("t78VoxRead"))
}

func (p *mousePort) setVoxLines(lines js.Value) {
	if lines.Type() != js.TypeNumber {
		return
	}
	if v := lines.Int() & 0x0f; v != p.voxLines {
		p.voxLines = v
		p.dirty = true
	}
}

// A keypad key held or let go (the worker's keypad call): port 0 or 1, key a name of keypadKeys.
func (e *emulator) keypad(port int, key string, down bool) {
	bit, ok := keypadKeys[key]
	if e.bus == nil || port < 0 || port > 1 || !ok {
		return
	}
	p := e.bus.ports[port]
	if p == nil || p.kind != kindKeypad {
		return
	}
	if down {
		p.keys |= 1 << bit
	} else {
		p.keys &^= 1 << bit
	}
	p.dirty = true
}

// The cycle the controllers' clock is at (the AtariVox's, see the worker), or -1 with none plugged in.
func (e *emulator) cycle() float64 {
	if e.bus == nil {
		return -1
	}
	return float64(e.bus.cycle)
}

// Plugs in what the program reads in each port ({0: kind, 1: kind}, as the JS7800 worker's setControllers takes it) and the
// AtariVox (in the right port, in place of what is read there): one of these for a paddle, driving controller, trak-ball,
// mouse, keypad or the AtariVox; a 7800 joystick (two buttons) for anything else, where one of these was. Ports that keep a
// joystick are left as test7800 made them (from the .a78 header). The controllers' clock and the program's port writes go on
// from the last plugging on the same console.
func (e *emulator) plugControllers() {
	if e.con == nil {
		return
	}
	bus := &controllerBus{con: e.con, pointer: pointer, released: -1}
	if old := e.bus; old != nil && old.con == e.con {
		bus.sixths, bus.cycle, bus.dra, bus.ctlswa, bus.released = old.sixths, old.cycle, old.dra, old.ctlswa, old.released
	}
	replaced := false
	for index := 0; index < 2; index++ {
		kind := controllerKinds[e.controllers[index]]
		if index == 1 && e.atariVox {
			kind = kindAtariVox
		}
		if kind == kindJoystick {
			if e.bus != nil && e.bus.ports[index] != nil {
				e.con.Plug(index, peripherals.NewStick(e.con.RIOT, e.con.TIA, index == 1, true))
				replaced = true
			}
			continue
		}
		p := &mousePort{bus: bus, index: index, kind: kind, voxLines: 0x0f}
		bus.ports[index] = p
	}
	for index, p := range bus.ports {
		if p == nil {
			continue
		}
		p.primary = index == 0 || bus.ports[0] == nil
		e.con.Plug(index, p)
	}
	if replaced {
		// (A new stick takes its inputs from the position SetPlayers gives its port.)
		e.con.SetPlayers(inputSources)
	}
	if bus.ports[0] == nil && bus.ports[1] == nil {
		bus = nil
	} else {
		bus.startFrame()
	}
	e.bus = bus
}
