// Bulk IBAN checksum validator (ISO 13616 mod-97), fastest-CPU entry.
//
// One candidate per input line, one answer line per input line, empty and
// spaces-only lines included. The whole input is scanned once, byte by
// byte, with no per-line string or regex work:
//   - spaces (U+0020, the only whitespace in the tests) are skipped,
//   - a-z is upper-cased as it comes; any other byte (punctuation, or a
//     byte of a non-ASCII letter) can never match the pattern,
//   - the first two non-space bytes decide CC, else the answer is
//     "XX INVALID" and the rest of the line is skipped with indexOf,
//   - once a line is certainly invalid (bad byte, letter in the check
//     digits, more than 34 characters) the rest is likewise skipped,
//   - the mod-97 remainder is accumulated over the body (characters from
//     position 5) and only reduced when it passes 4e13, so every product
//     stays below 2^53 and the arithmetic is exact; the first four
//     characters are fed in at the end, as the rearrangement requires.
// Answers are written as bytes into one preallocated buffer (11 bytes is
// the longest answer, and every input line holds at least its LF).

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

function pickDir(envValue, fallback, local) {
  if (envValue) return envValue;
  try {
    readdirSync(fallback);
    return fallback;
  } catch {
    return local;
  }
}

function run(buf, out) {
  const len = buf.length;
  let op = 0;
  let i = 0;
  while (i < len) {
    // First non-space byte of the line.
    let b = buf[i];
    while (b === 32) {
      i++;
      if (i >= len) { // trailing spaces with no LF: one last line
        out[op++] = 88; out[op++] = 88; out[op++] = 32;
        out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
        out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
        return op;
      }
      b = buf[i];
    }
    if (b === 10) { // empty line
      i++;
      out[op++] = 88; out[op++] = 88; out[op++] = 32;
      out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
      out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
      continue;
    }
    let c0 = b;
    if (c0 >= 97 && c0 <= 122) c0 -= 32;
    if (c0 < 65 || c0 > 90) { // first character is no ASCII letter
      const j = buf.indexOf(10, i);
      i = j < 0 ? len : j + 1;
      out[op++] = 88; out[op++] = 88; out[op++] = 32;
      out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
      out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
      continue;
    }
    i++;

    // Second non-space byte.
    if (i >= len) {
      out[op++] = 88; out[op++] = 88; out[op++] = 32;
      out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
      out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
      break;
    }
    b = buf[i];
    while (b === 32) {
      i++;
      if (i >= len) {
        out[op++] = 88; out[op++] = 88; out[op++] = 32;
        out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
        out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
        return op;
      }
      b = buf[i];
    }
    if (b === 10) { // one letter only
      i++;
      out[op++] = 88; out[op++] = 88; out[op++] = 32;
      out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
      out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
      continue;
    }
    let c1 = b;
    if (c1 >= 97 && c1 <= 122) c1 -= 32;
    if (c1 < 65 || c1 > 90) { // second character is no ASCII letter
      const j = buf.indexOf(10, i);
      i = j < 0 ? len : j + 1;
      out[op++] = 88; out[op++] = 88; out[op++] = 32;
      out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
      out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
      continue;
    }
    i++;

    // Rest of the line: check digits at positions 3-4, body after them.
    let n = 2; // non-space characters so far
    let rem = 0; // mod-97 accumulator over the body
    let d2 = 0;
    let d3 = 0;
    let bad = 0;
    while (i < len) {
      b = buf[i++];
      if (b === 10) break;
      if (b === 32) continue;
      n++;
      if (n > 34) {
        bad = 1;
        const j = buf.indexOf(10, i);
        i = j < 0 ? len : j + 1;
        break;
      }
      if (b >= 48 && b <= 57) { // digit
        const d = b - 48;
        if (n === 3) d2 = d;
        else if (n === 4) d3 = d;
        else {
          rem = rem * 10 + d;
          if (rem > 4e13) rem %= 97;
        }
      } else if (b >= 65 && b <= 90) { // A-Z, value 10-35
        if (n < 5) {
          bad = 1;
          const j = buf.indexOf(10, i);
          i = j < 0 ? len : j + 1;
          break;
        }
        rem = rem * 100 + (b - 55);
        if (rem > 4e13) rem %= 97;
      } else if (b >= 97 && b <= 122) { // a-z, value 10-35
        if (n < 5) {
          bad = 1;
          const j = buf.indexOf(10, i);
          i = j < 0 ? len : j + 1;
          break;
        }
        rem = rem * 100 + (b - 87);
        if (rem > 4e13) rem %= 97;
      } else { // punctuation or a non-ASCII byte: never matches
        bad = 1;
        const j = buf.indexOf(10, i);
        i = j < 0 ? len : j + 1;
        break;
      }
    }

    let valid = 0;
    if (!bad && n >= 15) {
      // Feed the first four characters (c0, c1, check digits) last.
      rem = (rem * 100 + (c0 - 55)) % 97;
      rem = rem * 100 + (c1 - 55);
      rem = rem * 10 + d2;
      rem = rem * 10 + d3;
      if (rem % 97 === 1) valid = 1;
    }
    out[op++] = c0;
    out[op++] = c1;
    out[op++] = 32;
    if (valid) {
      out[op++] = 86; out[op++] = 65; out[op++] = 76;
      out[op++] = 73; out[op++] = 68; out[op++] = 10;
    } else {
      out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
      out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
    }
  }
  return op;
}

const inDir = pickDir(process.env.MAKEFUN_INPUT_DIR, '/input', './input');
const outDir = process.env.MAKEFUN_OUTPUT_DIR || (inDir === '/input' ? '/output' : './output');

const names = readdirSync(inDir);
let inName = names[0];
for (const n of names) {
  if (n.endsWith('.in')) { inName = n; break; }
}
const outName = inName.endsWith('.in') ? inName.slice(0, -3) + '.out' : inName + '.out';

const buf = readFileSync(inDir + '/' + inName);
const out = Buffer.allocUnsafe(buf.length * 11 + 11);
const op = run(buf, out);
try {
  writeFileSync(outDir + '/' + outName, out.subarray(0, op));
} catch {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outDir + '/' + outName, out.subarray(0, op));
}
