// Fastest Phone Normalizer.
//
// Reads the one /input/<id>.in file, writes /output/<id>.out with one
// line per input line: the E.164 form, or INVALID. The reading of a
// line is exactly the competition's seven steps: drop a well-formed
// extension tail, strip noise, take at most one international prefix
// (+, 00 or 011; ten bare digits starting 2-9 are North American),
// match a calling code from the 46-code table, drop one trunk 0 where
// the table has one, then check the national number's length and first
// digit (Italy keeps its 0; +1 starts 2-9).
//
// One pass over the input bytes, digits collected into a reused
// buffer, answers written into a reused output buffer. No strings per
// line, no regular expressions.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Packed table entry: bits 6..11 = allowed national lengths,
// bit 14 = Italy (leading 0 kept), bit 15 = trunk prefix 0.
const T2 = new Int32Array(100); // two-digit calling codes, 0 = none
const T3 = new Int32Array(1000); // three-digit calling codes
const CODES2 = [
  20, 34560, 27, 33280, 30, 1024, 31, 33280, 32, 33536, 33, 33280,
  34, 512, 39, 20416, 40, 33280, 41, 33280, 44, 34304, 45, 256,
  46, 33664, 47, 256, 48, 512, 49, 36800, 51, 33536, 52, 1024,
  55, 35840, 56, 512, 60, 34560, 61, 33280, 64, 34560, 65, 256,
  66, 33536, 81, 34304, 82, 34560, 84, 34304, 86, 35840, 90, 33792,
  91, 33792, 92, 34304, 94, 33280,
];
const CODES3 = [
  212, 33280, 234, 34048, 254, 33280, 351, 512, 353, 33664, 380, 33280,
  420, 512, 852, 256, 886, 33536, 966, 33280, 971, 33536, 972, 33536,
];
for (let i = 0; i < CODES2.length; i += 2) T2[CODES2[i]] = CODES2[i + 1];
for (let i = 0; i < CODES3.length; i += 2) {
  T3[CODES3[i]] = CODES3[i + 1];
  T2[(CODES3[i] / 10) | 0] = -2; // prefix of a three-digit code
}

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inputDir).find((f) => f.endsWith(".in"));
const buf = readFileSync(inputDir + "/" + name);
const n = buf.length;

let out = Buffer.allocUnsafe(n + (n >> 1) + 64);
let o = 0;
const digits = new Uint8Array(24);

let pos = 0;
while (pos < n) {
  let lf = buf.indexOf(10, pos);
  let next;
  if (lf < 0) { lf = n; next = n; } else next = lf + 1;
  let end = lf;
  if (end > pos && lf < n && buf[end - 1] === 13) end--; // CR of CR LF

  if (o + 24 > out.length) {
    const grown = Buffer.allocUnsafe(out.length * 2 + 64);
    out.copy(grown, 0, 0, o);
    out = grown;
  }

  // Steps 1-2: scan the number part, collecting digits; a letter or
  // '#' starts the extension tail, which must be well-formed.
  let dc = 0; // digit count
  let plus = 0;
  let bad = 0;
  for (let i = pos; i < end; i++) {
    const c = buf[i];
    if (c >= 48 && c <= 57) {
      if (dc < 24) digits[dc] = c;
      dc++;
      if (dc > 18) { bad = 1; break; } // longer than any valid form
    } else if (c === 43) { // '+'
      if (plus || dc > 0) { bad = 1; break; }
      plus = 1;
    } else if (c === 32 || c === 9 || c === 45 || c === 46 ||
               c === 47 || c === 40 || c === 41) {
      // noise: space, tab, hyphen, dot, slash, brackets
    } else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) {
      // Extension tail from i to end: marker, blanks, 1-6 digits, blanks.
      let p;
      if (c === 35) p = i + 1; // '#'
      else if ((c | 32) === 120) p = i + 1; // 'x'
      else if ((c | 32) === 101 && i + 2 < end &&
               (buf[i + 1] | 32) === 120 && (buf[i + 2] | 32) === 116) {
        // 'ext', 'ext.' or 'extension'
        if (i + 8 < end &&
            (buf[i + 3] | 32) === 101 && (buf[i + 4] | 32) === 110 &&
            (buf[i + 5] | 32) === 115 && (buf[i + 6] | 32) === 105 &&
            (buf[i + 7] | 32) === 111 && (buf[i + 8] | 32) === 110) {
          p = i + 9;
        } else if (i + 3 < end && buf[i + 3] === 46) p = i + 4;
        else p = i + 3;
      } else { bad = 1; break; }
      while (p < end && (buf[p] === 32 || buf[p] === 9)) p++;
      let extDigits = 0;
      while (p < end && buf[p] >= 48 && buf[p] <= 57) { p++; extDigits++; }
      if (extDigits < 1 || extDigits > 6) { bad = 1; break; }
      while (p < end && (buf[p] === 32 || buf[p] === 9)) p++;
      if (p !== end) bad = 1;
      break; // the tail is not part of the number either way
    } else { bad = 1; break; }
  }

  let start = -1; // index into digits where the calling code begins
  let nanp = 0;
  if (!bad && dc > 0) {
    // Step 3: international prefix.
    if (plus) start = 0;
    else if (digits[0] === 48) { // '0'
      if (dc >= 2 && digits[1] === 48) start = 2; // 00
      else if (dc >= 3 && digits[1] === 49 && digits[2] === 49) start = 3; // 011
    } else if (dc === 10 && digits[0] >= 50) nanp = 1; // bare NANP
    else start = 0;
  }

  if (nanp) {
    out[o++] = 43; out[o++] = 49; // "+1"
    for (let i = 0; i < 10; i++) out[o++] = digits[i];
    out[o++] = 10;
  } else if (start >= 0) {
    // Step 4: calling code.
    const rem = dc - start;
    let info = 0;
    let codeLen = 0;
    let isNanpCode = 0;
    if (rem >= 1 && digits[start] === 49) { // '1'
      info = 1 << 10;
      codeLen = 1;
      isNanpCode = 1;
    } else if (rem >= 2) {
      const two = (digits[start] - 48) * 10 + (digits[start + 1] - 48);
      info = T2[two];
      codeLen = 2;
      if (info === -2) {
        if (rem >= 3) {
          info = T3[two * 10 + (digits[start + 2] - 48)];
          codeLen = 3;
        } else info = 0;
      }
    }
    let ns = start + codeLen; // national part begins here
    // Step 5: one trunk 0.
    if (info > 0 && (info & 32768) && ns < dc && digits[ns] === 48) ns++;
    const natLen = dc - ns;
    // Step 6: length and first digit.
    if (info > 0 && natLen >= 6 && natLen <= 11 && (info & (1 << natLen)) &&
        (isNanpCode ? digits[ns] >= 50
                    : (info & 16384) !== 0 || digits[ns] !== 48)) {
      out[o++] = 43; // '+'
      for (let i = start; i < start + codeLen; i++) out[o++] = digits[i];
      for (let i = ns; i < dc; i++) out[o++] = digits[i];
      out[o++] = 10;
    } else {
      bad = 1;
    }
  } else {
    bad = 1;
  }

  if (bad) {
    out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
    out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
  }
  pos = next;
}

writeFileSync(outputDir + "/" + name.slice(0, -3) + ".out",
              out.subarray(0, o));
