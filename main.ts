// Graph Paper GP — the hand-in program for the make.fun best-racing-game
// bounty. Node 22, standard library only. It copies this directory's game/
// and screenshots/ into the output directory and writes dossier.json there
// with the vendored make.fun library, so the scorer can rebuild the same
// dossier byte for byte from what is handed in.
//
// Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The grader runs it with /output as the target instead.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, from the bounty's gate.json: only text_max_bytes
// shapes the dossier bytes; the others refuse an entry the scorer would
// refuse (more than 4 screenshots or one over 256 KiB; game/ over 993
// files or 48 MiB; a path under game/ over 1000 bytes). Failing here,
// locally, is where you read it — the grader keeps a run's output.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`hand-in written to ${out} (${dossier.length} byte dossier)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
