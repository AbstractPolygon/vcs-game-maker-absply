// usage: node tests/projects/mkmcp7800.cjs -> tests/projects/mcp_128k_7800.vcsgm and mcp_32k_7800.vcsgm: the ROM Options' Cartridge type
// set to MCP dev cart (cartType7800 'mcp', 7800basic's set mcpdevcart on, asked 2026-12-24), from bankset_textbg_128k_off_7800 (128k,
// banks switched) and bankset_textbg_32k_off_7800 (32k, no banks: the same ROM as Standard but for the option line).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
[['bankset_textbg_128k_off_7800.vcsgm', 'mcp_128k_7800.vcsgm'], ['bankset_textbg_32k_off_7800.vcsgm', 'mcp_32k_7800.vcsgm']].forEach(([from, to]) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, from), 'utf8'));
  doc.configuration.cartType7800 = 'mcp';
  doc.configuration.projectTitle = `MCP ${doc.configuration.romSize7800} 7800`;
  fs.writeFileSync(path.join(dir, to), yaml.dump(doc, {lineWidth: -1}));
  console.log(`wrote ${to}`);
});
