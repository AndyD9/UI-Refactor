// Parcours de validation : proposer des directions, valider une DA, puis le design system.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPreviewHtml } from './apercu.mjs';
import { buildCss, buildScopedCss } from './build.mjs';
import { ROOT, TOKENS_DIR, applyOverlay, flatten, loadTokens, loadTrees } from './tokens.mjs';
import { validateTokens } from './validate.mjs';

export const DA_DIR = join(ROOT, 'da');
const today = () => new Date().toISOString().slice(0, 10);

const DEFAULT_STATE = { da: { statut: 'a-proposer' }, designSystem: { statut: 'en-attente' } };

export function readState(daDir = DA_DIR) {
  const file = join(daDir, 'etat.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : structuredClone(DEFAULT_STATE);
}

export function writeState(state, daDir = DA_DIR) {
  writeFileSync(join(daDir, 'etat.json'), JSON.stringify(state, null, 2) + '\n');
}

export function loadDirections(daDir = DA_DIR) {
  const dir = join(daDir, 'directions');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
}

/** Problèmes de tokens par direction : { slug: [problèmes] }. */
export function validateDirections(directions, tokensDir = TOKENS_DIR) {
  const report = {};
  for (const direction of directions) {
    report[direction.slug] = validateTokens(loadTokens(tokensDir, direction.tokens), tokensDir);
  }
  return report;
}

/** Étape 1 : vérifie chaque direction et génère la page de comparaison. */
export function propose({ tokensDir = TOKENS_DIR, daDir = DA_DIR, outDir = join(ROOT, 'dist') } = {}) {
  const state = readState(daDir);
  if (state.da.statut === 'validee') {
    throw new Error(`La DA « ${state.da.choix} » est déjà validée. Supprimer da/etat.json pour rouvrir le choix.`);
  }
  const directions = loadDirections(daDir);
  if (!directions.length) throw new Error('Aucune direction dans da/directions/.');

  const report = validateDirections(directions, tokensDir);
  const failing = Object.entries(report).filter(([, problems]) => problems.length);
  if (failing.length) return { ok: false, report };

  const briefFile = join(daDir, 'brief.md');
  const brief = existsSync(briefFile)
    ? (/\*\*Produit\*\*\s*:\s*(.+)/.exec(readFileSync(briefFile, 'utf8'))?.[1] ?? '')
    : '';

  const previewDir = join(outDir, 'apercu');
  mkdirSync(previewDir, { recursive: true });
  writeFileSync(join(outDir, 'tokens.css'), buildCss(loadTokens(tokensDir)));
  writeFileSync(
    join(previewDir, 'directions.css'),
    directions.map((d) => buildScopedCss(loadTokens(tokensDir, d.tokens), `[data-da="${d.slug}"]`)).join('\n'),
  );
  const page = join(previewDir, 'index.html');
  writeFileSync(page, buildPreviewHtml(directions, { brief }));

  state.da = { statut: 'proposee', directions: directions.map((d) => d.slug), date: today() };
  writeState(state, daDir);
  return { ok: true, report, page, directions };
}

/** Étape 2 : fige la direction choisie dans tokens/ et ouvre l'étape design system. */
export function validateDa(slug, { tokensDir = TOKENS_DIR, daDir = DA_DIR } = {}) {
  const state = readState(daDir);
  if (state.da.statut === 'validee') throw new Error(`La DA « ${state.da.choix} » est déjà validée.`);
  if (state.da.statut !== 'proposee') throw new Error('Aucune proposition en cours : lancer d\'abord « da proposer ».');

  const direction = loadDirections(daDir).find((d) => d.slug === slug);
  if (!direction) throw new Error(`Direction inconnue « ${slug} » (disponibles : ${state.da.directions.join(', ')}).`);

  const trees = applyOverlay(loadTrees(tokensDir), direction.tokens);
  const problems = validateTokens(flatten(trees), tokensDir);
  if (problems.length) throw new Error(`La direction « ${slug} » ne passe pas la validation des tokens.`);

  for (const [file, tree] of Object.entries(trees)) {
    writeFileSync(join(tokensDir, file), JSON.stringify(tree, null, 2) + '\n');
  }
  const bullets = (items) => items.map((item) => `- ${item}`).join('\n');
  writeFileSync(
    join(daDir, 'da.md'),
    `# Direction artistique : ${direction.nom}\n\nValidée le ${today()}. Ce document fait foi : toute interface doit s'y conformer.\n\n` +
      `## Intention\n\n${direction.intention}\n\n## Principes\n\n${bullets(direction.principes)}\n\n## Interdits\n\n${bullets(direction.interdits)}\n`,
  );

  state.da = { statut: 'validee', choix: slug, nom: direction.nom, polices: direction.polices, date: today() };
  state.designSystem = { statut: 'a-proposer' };
  writeState(state, daDir);
  return direction;
}
