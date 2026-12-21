# Fastest Phone Normalizer

[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/vivcupu21/phone-normalizer-20261222/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/vivcupu21/phone-normalizer-20261222/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github)

A Node 22 program that normalizes messy international phone numbers
to E.164, one per line, writing `INVALID` for a line that cannot be
normalized. It reads the single input file in `/input` (or
`$MAKEFUN_INPUT_DIR`) and writes the matching file in `/output` (or
`$MAKEFUN_OUTPUT_DIR`), offline, standard library only.

How a line is read:

- A trailing extension (`x`, `ext`, `ext.`, `extension` or `#`, then
  1–6 digits) is dropped; any other letter tail is `INVALID`.
- Spaces, tabs, hyphens, dots, slashes and brackets are noise; one
  leading `+` is allowed, never after a digit.
- One international prefix is taken: `+`, `00` or `011`. Ten bare
  digits starting 2–9 are a North American number; a bare trunk `0`
  names no country and is `INVALID`.
- The calling code must be one of the competition's 46 codes; one
  trunk `0` is dropped where the table has one (Italy keeps its 0),
  and the national number must have an allowed length and first
  digit (`+1` numbers start 2–9).

`main.ts` is a one-line import of `run.mjs`, which makes one pass
over the input bytes with no per-line strings or regular
expressions, so the timed runs stay close to Node's own start-up.
