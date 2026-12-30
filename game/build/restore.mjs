// Run once after cloning: node build/restore.mjs   (inside game/)
// game/ holds text files only. This copies the binary files (meshes, textures, fonts, sound tables, icons) from web/public/, where they carry a content hash in their names, back to where the build expects them.
import { copyFileSync as cp, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url))); const DONE = 'build/restored.txt';
if (existsSync('assets') && !existsSync(DONE)) { console.error('game/assets/ is there already and was not made by this script: nothing done'); process.exit(1); }      // never write over somebody's own work
const W = '../web/public/', A = W + 'assets/', bare = (f) => f.replace(/\.[0-9a-f]{10}(\.\w+)$/, '$1'); let n = 0;
const take = (from, to, want) => { mkdirSync(to, { recursive: true }); for (const f of readdirSync(from)) if (want.test(f)) { cp(from + f, to + bare(f)); n++; } };
take(A, 'assets/', /^(?!art_).*\.(bin|json|lut|mp4)$/);             // packs, film of the podium
for (const d of ['tex/', 'font/', 'snd/']) take(A + d, 'assets/' + d, /\./);
take(A + 'ph/', 'assets/', /^hands0/);                              // hands for phones
take(A + 'ph/', 'build/phone/tex/', /\.webp$/);                     // textures for phones: with these the build does not have to calculate them again
take(A, 'build/start/', /^art_/);                                   // pictures of the first page
take(W + 'icons/', 'build/web/', /\.png$/); cp(W + 'favicon.ico', 'build/web/favicon.ico');
cp(A + 'ph/' + readdirSync(A + 'ph').find((f) => f.startsWith('podium.')), 'build/podium_small.mp4');
writeFileSync('build/version.txt', JSON.parse(readFileSync(W + 'version.json')).version); mkdirSync('dist', { recursive: true }); writeFileSync(DONE, 'game/assets/ was made by build/restore.mjs from web/public/\n');
console.log(n + 2, 'files restored, version', readFileSync('build/version.txt', 'utf8'));
