// Where a PXE program's RAM is: the software 6502 keeps its memory in the ARM's memory, not the 6507's. PXE builds made before the
// PXE-post.arm update kept a pointer to it in pRAM; now pRAM stays 0 and the memory is inside the CPU object (cpu), at an offset that
// CPU::read and CPU::write load from their literal pools (0x1176: the 6502's address a at cpu + 0x1176 + a). The offset is read from
// CPU::read's first `ldr rN, [pc, #imm]`, so a later PXE-post.arm with another layout still works.
// ramBase(cart) -> the ARM address of the 6502's address 0 (null before the program has started);
// peekRam(cart, address) -> the byte of the 6502's address (0 when it cannot be read yet).
const ramBase = (cart) => {
  const symbols = cart._linked.symbols;
  if (!cart._started) return null;
  if (symbols.pRAM !== undefined) {
    const pointer = cart._read(symbols.pRAM, 4) >>> 0;
    if (pointer) return pointer;
  }
  const read = symbols._ZN3CPU4readEt;
  if (symbols.cpu === undefined || read === undefined) return null;
  const start = (read >>> 0) & ~1;
  for (let at = start; at < start + 0x80; at += 2) {
    const instruction = cart._read(at, 2) & 0xffff;
    if ((instruction & 0xf800) === 0x4800) {
      const offset = cart._read(((at + 4) & ~3) + (instruction & 0xff) * 4, 4) >>> 0;
      if (offset >= 0x10000) throw new Error(`pxe-ram: CPU::read's first literal is ${offset.toString(16)}, not an offset into the CPU object`);
      return (symbols.cpu >>> 0) + offset;
    }
  }
  throw new Error('pxe-ram: no literal load in CPU::read');
};

const peekRam = (cart, address) => {
  const base = ramBase(cart);
  if (base === null) return 0;
  return cart._read(base + address, 2) & 255;
};

module.exports = {ramBase, peekRam};
