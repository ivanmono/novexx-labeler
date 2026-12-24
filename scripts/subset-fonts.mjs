#!/usr/bin/env node
/**
 * Cut the Ioskeley Mono files down to the characters the HMI can show (P4-06): Latin with all European
 * accents, punctuation, and the signs used for units and keys. Glyph shapes and features stay as they are.
 *
 *   node scripts/subset-fonts.mjs <folder with the original IoskeleyMono-*.woff2 or .ttf>
 *
 * Run it on the originals (release v2.2.0, github.com/ahatem/IoskeleyMono), never on its own output.
 */
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

const from = process.argv[2];
if (!from) {
  console.error('Usage: node scripts/subset-fonts.mjs <folder with the original fonts>');
  process.exit(1);
}
const OUT = 'src/assets/fonts/ioskeley-mono';
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join('');
const TEXT = [
  span(0x20, 0x7e), // ASCII
  span(0xa0, 0x17f), // Latin-1, Latin Extended-A
  'ȘșȚțẞ', // Romanian, capital sharp s
  'ƠơƯư\u0300\u0301\u0303\u0309\u0323' + span(0x1ea0, 0x1ef9), // Vietnamese
  span(0x2010, 0x2015), // hyphens and dashes
  '‘’‚“”„†•…‰‹›€™−×÷±≈≠≤≥√∞∅Ω',
  '←↑→↓↔↕⇧⌫⌦↵⏎␣✓✗●○■□▲▼◀▶└★',
].join('');

for (const weight of ['Regular', 'SemiBold', 'Bold']) {
  const name = `IoskeleyMono-${weight}`;
  const file = ['.woff2', '.ttf'].map((e) => path.join(from, name + e)).find((f) => fs.existsSync(f));
  const input = fs.readFileSync(file);
  const output = await subsetFont(input, TEXT, { targetFormat: 'woff2' });
  fs.writeFileSync(path.join(OUT, `${name}.woff2`), output);
  console.log(`${name}: ${Math.round(input.length / 1024)} KB → ${Math.round(output.length / 1024)} KB`);
}
