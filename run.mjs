// Fastest Phone Normalizer entry.
//
// One pass over the input bytes. Each line is scanned once: digits are
// collected into a small reused array, noise characters are skipped, a
// single leading '+' is noted, and the first letter or '#' starts the
// extension tail, which is validated in place and dropped. The answer
// line is written straight into a preallocated output buffer, so the
// whole run builds no per-line strings.
//
// Calling-code table from the rules: for each code we store a bitmask of
// the allowed national-number lengths (bit n set means length n is
// allowed), plus flag bits above the mask: TRUNK (a single 0 after the
// code is dropped), ITALY (+39 keeps a leading 0) and NANP (+1 national
// numbers must start with 2-9). Two-digit codes live in T2 indexed by
// the code itself, three-digit codes in T3.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const TRUNK = 4096;
const ITALY = 8192;
const NANP = 16384;

const T2 = new Uint16Array(100);
const T3 = new Uint16Array(1000);

// Two-digit calling codes.
T2[20] = TRUNK | (1 << 8) | (1 << 9) | (1 << 10); // Egypt
T2[27] = TRUNK | (1 << 9); // South Africa
T2[30] = 1 << 10; // Greece
T2[31] = TRUNK | (1 << 9); // Netherlands
T2[32] = TRUNK | (1 << 8) | (1 << 9); // Belgium
T2[33] = TRUNK | (1 << 9); // France
T2[34] = 1 << 9; // Spain
T2[39] = ITALY | (1 << 6) | (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11); // Italy
T2[40] = TRUNK | (1 << 9); // Romania
T2[41] = TRUNK | (1 << 9); // Switzerland
T2[44] = TRUNK | (1 << 9) | (1 << 10); // United Kingdom
T2[45] = 1 << 8; // Denmark
T2[46] = TRUNK | (1 << 7) | (1 << 8) | (1 << 9); // Sweden
T2[47] = 1 << 8; // Norway
T2[48] = 1 << 9; // Poland
T2[49] = TRUNK | (1 << 6) | (1 << 7) | (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11); // Germany
T2[51] = TRUNK | (1 << 8) | (1 << 9); // Peru
T2[52] = 1 << 10; // Mexico
T2[55] = TRUNK | (1 << 10) | (1 << 11); // Brazil
T2[56] = 1 << 9; // Chile
T2[60] = TRUNK | (1 << 8) | (1 << 9) | (1 << 10); // Malaysia
T2[61] = TRUNK | (1 << 9); // Australia
T2[64] = TRUNK | (1 << 8) | (1 << 9) | (1 << 10); // New Zealand
T2[65] = 1 << 8; // Singapore
T2[66] = TRUNK | (1 << 8) | (1 << 9); // Thailand
T2[81] = TRUNK | (1 << 9) | (1 << 10); // Japan
T2[82] = TRUNK | (1 << 8) | (1 << 9) | (1 << 10); // South Korea
T2[84] = TRUNK | (1 << 9) | (1 << 10); // Vietnam
T2[86] = TRUNK | (1 << 10) | (1 << 11); // China
T2[90] = TRUNK | (1 << 10); // Turkey
T2[91] = TRUNK | (1 << 10); // India
T2[92] = TRUNK | (1 << 9) | (1 << 10); // Pakistan
T2[94] = TRUNK | (1 << 9); // Sri Lanka

// Three-digit calling codes.
T3[212] = TRUNK | (1 << 9); // Morocco
T3[234] = TRUNK | (1 << 8) | (1 << 10); // Nigeria: 8 or 10, never 9
T3[254] = TRUNK | (1 << 9); // Kenya
T3[351] = 1 << 9; // Portugal
T3[353] = TRUNK | (1 << 7) | (1 << 8) | (1 << 9); // Ireland
T3[380] = TRUNK | (1 << 9); // Ukraine
T3[420] = 1 << 9; // Czechia
T3[852] = 1 << 8; // Hong Kong
T3[886] = TRUNK | (1 << 8) | (1 << 9); // Taiwan
T3[966] = TRUNK | (1 << 9); // Saudi Arabia
T3[971] = TRUNK | (1 << 8) | (1 << 9); // United Arab Emirates
T3[972] = TRUNK | (1 << 8) | (1 << 9); // Israel

// Byte classes for the scan: 2 is noise (tab, hyphen, dot, slash,
// brackets; the space is checked before the table because it is the
// commonest noise), 4 starts an extension tail (a letter or '#').
// Everything else stays 0 and settles the line INVALID.
const CLS = new Uint8Array(128);
CLS[9] = CLS[45] = CLS[46] = CLS[47] = CLS[40] = CLS[41] = 2;
for (let c = 65; c <= 90; c++) CLS[c] = CLS[c + 32] = 4;
CLS[35] = 4;

// The one file in the input directory is the test case; the answer goes
// to the same name with .out in the output directory. The grader mounts
// /input and /output; local grading hands the directories over through
// the environment instead.
const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
let name = "";
for (const entry of readdirSync(inDir)) {
  if (entry.endsWith(".in")) { name = entry; break; }
}
const inp = readFileSync(inDir + "/" + name);
const n = inp.length;

// Answers are never much longer than the input; the buffer still grows
// on demand so a file of empty lines (1 byte in, 8 bytes out) is safe.
let out = Buffer.allocUnsafe(n + (n >> 1) + 1024);
let op = 0;

const dig = new Uint8Array(64); // digits of the current line, as values
let pos = 0;

while (pos < n) {
  let dc = 0; // digit count
  let plus = 0;
  let bad = 0;

  // Scan one line, up to and including its LF.
  while (pos < n) {
    const c = inp[pos++];
    if (c === 10) break; // LF ends the line
    if (c >= 48 && c <= 57) { // digit
      // Lines hold at most 64 characters, so dig never overflows; and
      // no valid line has more than 17 digits (011 + code + trunk +
      // 11-digit national number), so past that the line is settled
      // INVALID and the rest of it can be skipped in one native scan.
      dig[dc++] = c - 48;
      if (dc > 17) {
        bad = 1;
        pos = inp.indexOf(10, pos);
        pos = pos < 0 ? n : pos + 1;
        break;
      }
    } else if (c === 32 || CLS[c] === 2) {
      // Noise: space, tab, hyphen, dot, slash, brackets. Skipped.
    } else if (c === 43) { // '+'
      if (plus || dc > 0) { // a second +, or one after a digit
        bad = 1;
        pos = inp.indexOf(10, pos);
        pos = pos < 0 ? n : pos + 1;
        break;
      }
      plus = 1;
    } else if (c === 13) { // CR is only the CR of a CR LF line end
      if (pos < n && inp[pos] !== 10) {
        bad = 1;
        pos = inp.indexOf(10, pos);
        pos = pos < 0 ? n : pos + 1;
        break;
      }
    } else if (CLS[c] === 4) {
      // First letter or '#': the rest of the line must be an extension
      // tail -- marker, blanks, 1 to 6 digits, blanks, end of line.
      let p = pos; // first byte after the letter we just consumed
      const first = c | 32; // lowercase (letters only reach here, or #)
      if (c === 35 || first === 120) {
        // '#' or 'x' marker: nothing more to match.
      } else if (first === 101 && (inp[p] | 32) === 120 && (inp[p + 1] | 32) === 116) {
        p += 2; // consumed "ext" together with the leading 'e'
        if (inp[p] === 46) {
          p++; // "ext." marker
        } else if ((inp[p] | 32) === 101 && (inp[p + 1] | 32) === 110 &&
                   (inp[p + 2] | 32) === 115 && (inp[p + 3] | 32) === 105 &&
                   (inp[p + 4] | 32) === 111 && (inp[p + 5] | 32) === 110) {
          p += 6; // "extension" marker
        }
      } else {
        bad = 1; // a letter that starts no marker
        p = pos;
      }
      while (inp[p] === 32 || inp[p] === 9) p++;
      let extDigits = 0;
      while (inp[p] >= 48 && inp[p] <= 57) { p++; extDigits++; }
      if (extDigits < 1 || extDigits > 6) bad = 1;
      while (inp[p] === 32 || inp[p] === 9) p++;
      if (inp[p] === 13) p++; // allow the CR of a CR LF line end
      if (p < n && inp[p] !== 10) bad = 1; // junk after the extension
      // Skip whatever is left of this line.
      pos = p;
      while (pos < n && inp[pos] !== 10) pos++;
      if (pos < n) pos++; // the LF itself
      break;
    } else {
      // Any other character settles the line INVALID; skip its rest.
      bad = 1;
      pos = inp.indexOf(10, pos);
      pos = pos < 0 ? n : pos + 1;
      break;
    }
  }

  if (op + 24 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger, 0, 0, op);
    out = bigger;
  }

  // Decide the answer for this line.
  let ok = 0;
  let codeStart = 0; // index in dig where the calling code starts
  let codeLen = 0;
  let natStart = 0; // index in dig where the national number starts
  let bareNanp = 0;

  if (!bad && dc > 0) {
    if (plus) {
      codeStart = 0;
    } else if (dig[0] === 0) {
      if (dc >= 2 && dig[1] === 0) codeStart = 2; // 00 prefix
      else if (dc >= 3 && dig[1] === 1 && dig[2] === 1) codeStart = 3; // 011
      else codeStart = -1; // trunk 0 with no country named
    } else if (dc === 10 && dig[0] >= 2) {
      bareNanp = 1; // ten bare digits starting 2-9: North American
    } else {
      codeStart = 0;
    }

    if (bareNanp) {
      ok = 1;
    } else if (codeStart >= 0) {
      const rest = dc - codeStart;
      let info = 0;
      if (rest >= 1 && dig[codeStart] === 1) {
        info = NANP | (1 << 10);
        codeLen = 1;
      } else if (rest >= 2 && (info = T2[dig[codeStart] * 10 + dig[codeStart + 1]])) {
        codeLen = 2;
      } else if (rest >= 3) {
        info = T3[dig[codeStart] * 100 + dig[codeStart + 1] * 10 + dig[codeStart + 2]];
        codeLen = 3;
      }
      if (info) {
        natStart = codeStart + codeLen;
        let natLen = dc - natStart;
        // One trunk 0 after the calling code is dropped, where the
        // table gives the country a trunk prefix.
        if ((info & TRUNK) && natLen > 0 && dig[natStart] === 0) {
          natStart++;
          natLen--;
        }
        if (natLen <= 11 && ((info >> natLen) & 1) &&
            (dig[natStart] !== 0 || (info & ITALY)) &&
            (!(info & NANP) || dig[natStart] >= 2)) {
          ok = 1;
        }
      }
    }
  }

  if (ok && bareNanp) {
    out[op++] = 43; // '+'
    out[op++] = 49; // '1'
    for (let i = 0; i < 10; i++) out[op++] = 48 + dig[i];
    out[op++] = 10;
  } else if (ok) {
    out[op++] = 43; // '+'
    for (let i = codeStart; i < codeStart + codeLen; i++) out[op++] = 48 + dig[i];
    for (let i = natStart; i < dc; i++) out[op++] = 48 + dig[i];
    out[op++] = 10;
  } else {
    // "INVALID\n"
    out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
    out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
  }
}

const outName = name.endsWith(".in") ? name.slice(0, -3) + ".out" : name + ".out";
writeFileSync(outDir + "/" + outName, out.subarray(0, op));
