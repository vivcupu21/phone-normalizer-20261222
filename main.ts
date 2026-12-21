// Fastest Phone Normalizer -- entrypoint.
//
// The program itself lives in run.mjs next to this file. Node strips
// the types from a .ts file on every start, and that cost grows with
// the file, so this entrypoint stays a thin shell: a few lines of
// explanation for whoever reads the repo, and one import that hands
// over to the plain JavaScript implementation. All of the work --
// reading the test case, normalizing each line in one byte pass, and
// writing the answers -- happens in run.mjs.
import "./run.mjs";
