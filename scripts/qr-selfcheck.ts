// Self-check for src/lib/qr.ts. Run with:
//   npx esbuild scripts/qr-selfcheck.ts --bundle --platform=node --outfile=/tmp/qr-selfcheck.cjs
//   node /tmp/qr-selfcheck.cjs [path/to/qrcode-terminal/vendor/QRCode]
//
// 1. Known constants: data capacity per version, format and version BCH words.
// 2. For payloads that land in every version 1 to 10: the matrix has the right
//    size, encoding is deterministic, and an independent structural decoder
//    reads back the format info (both copies), version info (both copies),
//    Reed-Solomon blocks with zero syndromes, and the exact payload.
// 3. Optionally, a module-for-module comparison against Kazuhiko Arase's
//    reference implementation (shipped inside npm as qrcode-terminal), using
//    the same mask that implementation picked.

import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import {
  encodeQr,
  formatBits,
  versionBits,
  numDataCodewords,
  numRawDataModules,
  alignmentPositions,
  maskApplies,
  gfMultiply,
  type QrMatrix,
} from "../src/lib/qr";

let failures = 0;
function check(cond: boolean, msg: string) {
  if (!cond) {
    failures++;
    console.error("FAIL:", msg);
  }
}

// ─── 1. Constants ──────────────────────────────────────────────────────────
const DATA_M = [-1, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216];
for (let v = 1; v <= 10; v++) check(numDataCodewords(v) === DATA_M[v], `data codewords v${v}`);
check(formatBits(0) === 0x5412, "format bits M/0");
// Known level-M format strings from the specification's table.
const FORMAT_M = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0];
for (let m = 0; m < 8; m++) check(formatBits(m) === FORMAT_M[m], `format bits M/${m}`);
check(versionBits(7) === 0x07c94, "version bits 7");
check(versionBits(8) === 0x085bc, "version bits 8");
check(versionBits(9) === 0x09a99, "version bits 9");
check(versionBits(10) === 0x0a4d3, "version bits 10");

// ─── 2. Independent structural decoder ─────────────────────────────────────
const ECC = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

function functionMap(version: number): boolean[][] {
  const size = version * 4 + 17;
  const f = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fill = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) f[y][x] = true;
  };
  fill(0, 0, 9, 9); // finder + separator + format
  fill(size - 8, 0, 8, 9);
  fill(0, size - 8, 9, 8);
  fill(6, 0, 1, size);
  fill(0, 6, size, 1);
  const a = alignmentPositions(version);
  const last = a.length - 1;
  a.forEach((cy, i) =>
    a.forEach((cx, j) => {
      // The three corners that would sit on a finder pattern are skipped.
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      fill(cx - 2, cy - 2, 5, 5);
    })
  );
  if (version >= 7) {
    fill(size - 11, 0, 3, 6);
    fill(0, size - 11, 6, 3);
  }
  return f;
}

function readFormat(m: QrMatrix): [number, number] {
  const size = m.length;
  const b = (x: number, y: number) => (m[y][x] ? 1 : 0);
  let a = 0;
  // Bits 0..14 in the order they were written (bit i at these positions).
  const first: [number, number][] = [];
  for (let i = 0; i <= 5; i++) first.push([8, i]);
  first.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i < 15; i++) first.push([14 - i, 8]);
  first.forEach(([x, y], i) => (a |= b(x, y) << i));
  let c = 0;
  const second: [number, number][] = [];
  for (let i = 0; i < 8; i++) second.push([size - 1 - i, 8]);
  for (let i = 8; i < 15; i++) second.push([8, size - 15 + i]);
  second.forEach(([x, y], i) => (c |= b(x, y) << i));
  return [a, c];
}

function readVersion(m: QrMatrix): [number, number] {
  const size = m.length;
  let a = 0;
  let c = 0;
  for (let i = 0; i < 18; i++) {
    const p = size - 11 + (i % 3);
    const q = Math.floor(i / 3);
    if (m[q][p]) a |= 1 << i;
    if (m[p][q]) c |= 1 << i;
  }
  return [a, c];
}

function decode(m: QrMatrix, label: string): string | null {
  const size = m.length;
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 10) {
    check(false, `${label}: bad size ${size}`);
    return null;
  }
  const [f1, f2] = readFormat(m);
  check(f1 === f2, `${label}: format copies differ`);
  const mask = FORMAT_M.indexOf(f1);
  check(mask >= 0, `${label}: format word not level M`);
  check(m[size - 8][8], `${label}: dark module missing`);
  if (version >= 7) {
    const [v1, v2] = readVersion(m);
    check(v1 === versionBits(version) && v2 === versionBits(version), `${label}: version info`);
  }
  // Finder centres and timing pattern.
  check(m[3][3] && m[3][size - 4] && m[size - 4][3], `${label}: finder centres`);
  for (let i = 8; i < size - 8; i++) check(m[6][i] === (i % 2 === 0) && m[i][6] === (i % 2 === 0), `${label}: timing ${i}`);

  const fmap = functionMap(version);
  let dataModules = 0;
  for (const row of fmap) for (const cell of row) if (!cell) dataModules++;
  check(dataModules === numRawDataModules(version), `${label}: raw module count ${dataModules}`);

  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = upward ? size - 1 - vert : vert;
        if (fmap[y][x]) continue;
        bits.push((m[y][x] !== maskApplies(mask, x, y)) ? 1 : 0);
      }
    }
  }
  const raw: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) raw.push(bits.slice(i, i + 8).reduce((acc, b) => (acc << 1) | b, 0));

  // De-interleave.
  const nb = BLOCKS[version];
  const ecc = ECC[version];
  const total = raw.length;
  const shortLen = Math.floor(total / nb);
  const numShort = nb - (total % nb);
  const blocks: number[][] = Array.from({ length: nb }, () => []);
  let k = 0;
  const maxData = shortLen - ecc + 1;
  for (let i = 0; i < maxData; i++) {
    for (let j = 0; j < nb; j++) {
      if (i === shortLen - ecc && j < numShort) continue;
      blocks[j].push(raw[k++]);
    }
  }
  for (let i = 0; i < ecc; i++) for (let j = 0; j < nb; j++) blocks[j].push(raw[k++]);
  check(k === total, `${label}: codeword count`);

  // Syndromes: the codeword polynomial must vanish at alpha^0..alpha^(ecc-1).
  const data: number[] = [];
  blocks.forEach((block, bi) => {
    let alpha = 1;
    for (let s = 0; s < ecc; s++) {
      let acc = 0;
      for (const c of block) acc = gfMultiply(acc, alpha) ^ c;
      check(acc === 0, `${label}: block ${bi} syndrome ${s}`);
      alpha = gfMultiply(alpha, 2);
    }
    data.push(...block.slice(0, block.length - ecc));
  });

  let pos = 0;
  const read = (n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const byte = data[(pos + i) >>> 3];
      v = (v << 1) | ((byte >>> (7 - ((pos + i) & 7))) & 1);
    }
    pos += n;
    return v;
  };
  const mode = read(4);
  check(mode === 0b0100, `${label}: byte mode`);
  const len = read(version < 10 ? 8 : 16);
  const out: number[] = [];
  for (let i = 0; i < len; i++) out.push(read(8));
  return new TextDecoder().decode(new Uint8Array(out));
}

const samples: string[] = [
  "A",
  "K7QM-2XPD",
  "https://example.org/r/0123456789abcdef",
  "Ticket for [name] at the Spring Gala, table 4",
];
// Lengths chosen to land exactly at each version's byte capacity.
for (let v = 1; v <= 10; v++) {
  const cap = numDataCodewords(v) - (v < 10 ? 2 : 3);
  samples.push("x".repeat(cap));
  if (v > 1) samples.push("y".repeat(numDataCodewords(v - 1) - (v - 1 < 10 ? 2 : 3) + 1));
}
samples.push("Café ✓ ünïcode");

const versionsSeen = new Set<number>();
for (const s of samples) {
  const label = JSON.stringify(s.length > 24 ? `${s.slice(0, 20)}...(${s.length})` : s);
  const a = encodeQr(s);
  const b = encodeQr(s);
  versionsSeen.add(a.version);
  check(a.size === a.version * 4 + 17 && a.modules.length === a.size && a.modules.every((r) => r.length === a.size), `${label}: size`);
  check(JSON.stringify(a.modules) === JSON.stringify(b.modules) && a.mask === b.mask, `${label}: deterministic`);
  for (let mask = 0; mask < 8; mask++) {
    const forced = encodeQr(s, { mask });
    const decoded = decode(forced.modules, `${label} mask ${mask}`);
    check(decoded === s, `${label} mask ${mask}: payload round trip (got ${JSON.stringify(decoded)})`);
  }
}
for (let v = 1; v <= 10; v++) check(versionsSeen.has(v), `no sample hit version ${v}`);
let threw = false;
try {
  encodeQr("z".repeat(214));
} catch {
  threw = true;
}
check(threw, "oversized payload should throw");

// ─── 3. Reference comparison ───────────────────────────────────────────────
const refDir = process.argv[2] ?? "/opt/node22/lib/node_modules/npm/node_modules/qrcode-terminal/vendor/QRCode";
let compared = 0;
if (existsSync(`${refDir}/index.js`)) {
  const require = createRequire(__filename);
  const QRCode = require(`${refDir}/index.js`);
  for (const s of samples) {
    if (/[^\x20-\x7e]/.test(s)) continue; // the reference writes UTF-16 code units, not UTF-8
    const ref = new QRCode(-1, 0 /* M */);
    ref.addData(s);
    ref.make();
    const n = ref.getModuleCount();
    const refM: boolean[][] = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => !!ref.isDark(y, x)));
    const [f] = readFormat(refM);
    const mask = FORMAT_M.indexOf(f);
    const mine = encodeQr(s, { mask });
    const same = mine.size === n && mine.modules.every((row, y) => row.every((cell, x) => cell === refM[y][x]));
    check(same, `reference mismatch for ${JSON.stringify(s.slice(0, 30))} (v${mine.version}, mask ${mask})`);
    check(decode(refM, `reference ${s.length}`) === s, `decoder reads reference output for length ${s.length}`);
    compared++;
  }
} else {
  console.log(`(reference implementation not found at ${refDir}; skipped comparison)`);
}

console.log(
  `QR self-check: ${samples.length} payloads x 8 masks decoded, versions ${[...versionsSeen].sort((x, y) => x - y).join(",")}, ` +
    `${compared} matched the reference module for module. ${failures === 0 ? "OK" : `${failures} FAILURES`}`
);
process.exit(failures === 0 ? 0 : 1);
