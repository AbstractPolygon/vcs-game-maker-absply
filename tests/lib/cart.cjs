// A cartridge for 6502.ts from ROM bytes: a PXE ROM (an ARM ELF file) is run by the app's CartridgePXE (tools/stellerator/pxe), a CDFJ+ ROM by its CartridgeCDFJPlus (tools/stellerator/cdf), the others
// by 6502.ts's cartridge factory (told a DPC+ ROM is one: see cartridgeTypeOf), the ARM of a DPC+ one timed.
const P = require('./paths.cjs');
const CF = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/cartridge/CartridgeFactory').default;
const CartridgePXE = require(P.REPO + 'tools/stellerator/pxe/CartridgePXE');
const {cartridgeTypeOf} = require(P.REPO + 'tools/stellerator/dpcplus-driver');
const CartridgeCDFJPlus = require(P.REPO + 'tools/stellerator/cdf/CartridgeCDFJPlus');
const {timeDpcPlusArm} = require(P.REPO + 'tools/stellerator/dpcplus-arm-time');
// (A CDFJ+ ROM is run by the app's CartridgeCDFJPlus, as in the app's worker.)
module.exports = async (rom, tvSpec = 'NTSC') => {
  if (CartridgePXE.matchesBuffer(rom)) return new CartridgePXE(rom, {tvSpec});
  if (CartridgeCDFJPlus.matchesBuffer(rom)) {
    const cart = new CartridgeCDFJPlus(rom);
    await cart.init();
    return cart;
  }
  const cart = await new CF().createCartridge(rom, cartridgeTypeOf(rom));
  // (The ARM of a DPC+ cartridge takes its time, as in the app's worker: see dpcplus-arm-time.js. ARMTIME=0: at once, as 6502.ts has it.)
  if (process.env.ARMTIME !== '0') timeDpcPlusArm(cart);
  return cart;
};
