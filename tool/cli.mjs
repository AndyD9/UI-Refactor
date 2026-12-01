#!/usr/bin/env node
// da tokens | build | lint [chemins…] [--json] | check
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve as resolvePath } from 'node:path';
import { writeBuild } from './build.mjs';
import { propose, readState, validateDa } from './da.mjs';
import { loadComponents, proposeDs, validateComponents } from './registre.mjs';
import { buildIndex, lintPaths } from './lint.mjs';
import { ROOT, loadTokens } from './tokens.mjs';
import { validateTokens } from './validate.mjs';

const args = process.argv.slice(2);
const command = args[0];
const json = args.includes('--json');
const paths = args.slice(1).filter((a) => !a.startsWith('--'));
const rel = (file) => relative(process.cwd(), file) || file;

function runTokens(tokens) {
  const problems = validateTokens(tokens);
  if (problems.length) {
    for (const p of problems) console.error(`tokens  ${p.token}  ${p.rule}  ${p.message}`);
    console.error(`\n${problems.length} problème(s) dans les tokens.`);
    return false;
  }
  if (!json) console.log(`Tokens valides : ${tokens.size} tokens, grille 4 px et contrastes respectés.`);
  return true;
}

function runBuild(tokens) {
  const files = writeBuild(tokens);
  if (!json) console.log(`Export écrit : ${files.map(rel).join(', ')}`);
  return true;
}

function runLint(tokens, targets) {
  if (!targets.length) {
    const configFile = join(ROOT, 'da.config.json');
    const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};
    targets = (config.include ?? ['src']).map((p) => join(ROOT, p));
  } else {
    targets = targets.map((p) => resolvePath(p));
  }
  const { problems, ignored, fileCount } = lintPaths(targets, buildIndex(tokens));
  if (json) {
    console.log(JSON.stringify({ fileCount, ignored, problems: problems.map((p) => ({ ...p, file: rel(p.file) })) }, null, 2));
    return problems.length === 0;
  }
  for (const p of problems) console.error(`${rel(p.file)}:${p.line}:${p.col}  ${p.rule}  ${p.message}`);
  const suffix = ignored ? `, ${ignored} dérogation(s)` : '';
  if (problems.length) console.error(`\n${problems.length} problème(s) dans ${fileCount} fichier(s)${suffix}.`);
  else console.log(`Lint réussi : ${fileCount} fichier(s) conforme(s)${suffix}.`);
  return problems.length === 0;
}

let ok;
try {
  const tokens = loadTokens();
  if (command === 'tokens') ok = runTokens(tokens);
  else if (command === 'build') ok = runTokens(tokens) && runBuild(tokens);
  else if (command === 'lint') ok = runLint(tokens, paths);
  else if (command === 'check') ok = runTokens(tokens) && runBuild(tokens) && runLint(tokens, paths);
  else if (command === 'etat') {
    const state = readState();
    console.log(`DA : ${state.da.statut}${state.da.choix ? ` (${state.da.choix})` : ''}`);
    console.log(`Design system : ${state.designSystem.statut}`);
    for (const [slug, c] of Object.entries(state.designSystem.composants ?? {})) console.log(`  ${c.statut === 'valide' ? '✔' : '·'} ${slug} (${c.niveau}) : ${c.statut}`);
    ok = true;
  } else if (command === 'proposer') {
    const result = propose();
    for (const [slug, problems] of Object.entries(result.report)) {
      for (const p of problems) console.error(`${slug}  ${p.token}  ${p.rule}  ${p.message}`);
    }
    if (result.ok) {
      console.log(`${result.directions.length} directions valides : ${result.directions.map((d) => d.nom).join(', ')}.`);
      console.log(`Page de comparaison : ${rel(result.page)}`);
    } else console.error('\nDes directions ne respectent pas les règles (grille, contrastes). Page non générée.');
    ok = result.ok;
  } else if (command === 'valider-da') {
    if (!paths[0]) throw new Error('Préciser la direction : da valider-da <nom>.');
    const direction = validateDa(paths[0]);
    runBuild(loadTokens());
    console.log(`DA « ${direction.nom} » validée et figée dans tokens/ et da/da.md.`);
    ok = true;
  } else if (command === 'registre') {
    // Catalogue compact des composants, à consulter avant de produire une interface.
    const state = readState().designSystem.composants ?? {};
    const catalogue = loadComponents().map((c) => ({
      nom: c.slug,
      niveau: c.level,
      statut: state[c.slug]?.statut ?? 'non-propose',
      role: c.fiche?.role ?? '',
      variantes: (c.fiche?.variantes ?? []).map((v) => v.classe),
      compose: c.fiche?.compose ?? [],
      dossier: rel(c.folder),
    }));
    if (json) console.log(JSON.stringify(catalogue, null, 2));
    else {
      for (const c of catalogue) {
        console.log(`${c.nom}  [${c.niveau}, ${c.statut}]  ${c.role}`);
        console.log(`    classes : ${c.variantes.join(' | ')}`);
        if (c.compose.length) console.log(`    composé de : ${c.compose.join(', ')}`);
      }
      console.log(`\nBalisage de référence : registre/<niveau>/<nom>/exemple.html. Règles d'usage : fiche.json du même dossier.`);
    }
    ok = true;
  } else if (command === 'proposer-ds') {
    const result = proposeDs();
    for (const p of result.problems) console.error(`${p.composant}  ${p.regle}  ${p.message}`);
    if (result.ok) {
      const waiting = Object.values(result.composants).filter((c) => c.statut !== 'valide').length;
      console.log(`${result.components.length} composants conformes, ${waiting} en attente de validation.`);
      console.log(`Page du registre : ${rel(result.page)}`);
    } else console.error(`\n${result.problems.length} problème(s) dans le registre. Page non générée.`);
    ok = result.ok;
  } else if (command === 'valider-composant') {
    if (!paths.length) throw new Error('Préciser les composants : da valider-composant <nom…> ou « tous ».');
    const done = validateComponents(paths);
    console.log(done.length ? `Validé : ${done.join(', ')}.` : 'Rien à valider.');
    ok = true;
  } else {
    console.error('Usage : da <tokens|build|lint|check|etat|registre|proposer|valider-da <nom>|proposer-ds|valider-composant <nom…|tous>> [chemins…] [--json]');
    process.exit(2);
  }
} catch (error) {
  console.error(`Erreur : ${error.message}`);
  process.exit(2);
}
process.exit(ok ? 0 : 1);
