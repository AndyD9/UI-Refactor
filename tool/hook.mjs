#!/usr/bin/env node
// Hook Claude Code (PostToolUse sur Edit|Write) : contrôle le fichier qui vient d'être modifié.
// Sortie 2 + message sur stderr : Claude reçoit les problèmes et doit les corriger.
// Sortie 0 + JSON : simple rappel injecté dans son contexte.
import { existsSync, readFileSync } from 'node:fs';
import { extname, relative, resolve as resolvePath, sep } from 'node:path';
import { readState } from './da.mjs';
import { buildIndex, isLintable, lintText } from './lint.mjs';
import { LEVELS, checkRegistry, loadComponents } from './registre.mjs';
import { ROOT, loadTokens } from './tokens.mjs';
import { validateTokens } from './validate.mjs';

const GENERATED = ['dist', 'node_modules', '.git'];
const FIXTURES = ['examples/non-conforme', 'tests'];

function readInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return {};
  }
}

/** Contrôle un fichier du projet. Retourne { problems: [...], notes: [...] }. */
export function checkFile(file) {
  const problems = [];
  const notes = [];
  const path = relative(ROOT, resolvePath(file));
  if (path.startsWith('..') || !existsSync(file)) return { problems, notes };
  const parts = path.split(sep);
  const posix = parts.join('/');
  if (GENERATED.includes(parts[0]) || FIXTURES.some((dir) => posix.startsWith(dir))) return { problems, notes };

  let tokens;
  try {
    tokens = loadTokens();
  } catch (error) {
    return { problems: [`tokens/ : ${error.message}`], notes };
  }

  if (parts[0] === 'tokens') {
    for (const p of validateTokens(tokens)) problems.push(`tokens  ${p.token}  ${p.rule}  ${p.message}`);
    notes.push('Les tokens portent la DA validée (da/da.md). Toute modification doit être demandée à l\'utilisateur, puis suivie de « node tool/cli.mjs build ».');
    return { problems, notes };
  }

  const index = buildIndex(tokens);
  const components = loadComponents();

  if (parts[0] === 'registre' && LEVELS.includes(parts[1]) && parts[2]) {
    const slug = parts[2];
    for (const p of checkRegistry(components, index).filter((p) => p.composant === slug)) {
      problems.push(`${slug}  ${p.regle}  ${p.message}`);
    }
    const known = readState().designSystem.composants?.[slug];
    const current = components.find((c) => c.slug === slug);
    if (!known) {
      notes.push(`« ${slug} » est un nouveau composant. Une fois css, fiche.json et exemple.html écrits, lancer « node tool/cli.mjs proposer-ds » et demander à l'utilisateur de le valider. Ne pas le valider soi-même.`);
    } else if (known.statut === 'valide' && current && current.empreinte !== known.empreinte) {
      notes.push(`« ${slug} » était validé et vient d'être modifié : il repasse « à valider ». Lancer « node tool/cli.mjs proposer-ds », puis demander à l'utilisateur de le revalider.`);
    }
    return { problems, notes };
  }

  if (!isLintable(file)) return { problems, notes };

  const text = readFileSync(file, 'utf8');
  const localVars = new Set([...text.matchAll(/(?:^|[;{\s"'])(--[\w-]+)\s*:/g)].map((m) => m[1]));
  for (const c of components) {
    for (const m of (c.css ?? '').matchAll(/(?:^|[;{\s])(--[\w-]+)\s*:/g)) localVars.add(m[1]);
  }
  for (const p of lintText(text, path, index, localVars).problems) {
    problems.push(`${path}:${p.line}:${p.col}  ${p.rule}  ${p.message}`);
  }

  // Dans le code d'application, toute classe devrait venir du registre.
  const ext = extname(file).toLowerCase();
  if (parts[0] !== 'apercu' && !posix.startsWith('examples/') && ext !== '.css' && ext !== '.scss' && ext !== '.less') {
    const registry = new Set(components.map((c) => c.slug));
    const unknown = new Set();
    for (const attr of text.matchAll(/\bclass(?:Name)?\s*=\s*["']([^"']*)["']/g)) {
      for (const name of attr[1].split(/\s+/).filter(Boolean)) {
        if (!registry.has(name.split(/__|--/)[0])) unknown.add(name);
      }
    }
    if (unknown.size) {
      notes.push(`Classes absentes du registre : ${[...unknown].join(', ')}. Réutiliser un composant existant (« node tool/cli.mjs registre »), ou proposer un nouveau composant dans registre/ avant de l'utiliser.`);
    }
  }
  return { problems, notes };
}

const isMain = process.argv[1] && resolvePath(process.argv[1]) === resolvePath(new URL(import.meta.url).pathname);
if (isMain) {
  const input = readInput();
  const file = process.argv[2] ?? input.tool_response?.filePath ?? input.tool_input?.file_path;
  if (!file) process.exit(0);
  let result;
  try {
    result = checkFile(file);
  } catch (error) {
    // Un hook cassé ne doit pas bloquer le travail : on signale et on laisse passer.
    console.log(JSON.stringify({ systemMessage: `Garde-fou DA en erreur : ${error.message}` }));
    process.exit(0);
  }
  if (result.problems.length) {
    console.error(
      `Garde-fou DA : ${result.problems.length} problème(s) dans le fichier modifié. Corriger avant de continuer, sans « da-ignore » sauf accord de l'utilisateur.\n` +
        result.problems.join('\n') +
        (result.notes.length ? `\n${result.notes.join('\n')}` : ''),
    );
    process.exit(2);
  }
  if (result.notes.length) {
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `Garde-fou DA : ${result.notes.join(' ')}` } }));
  }
  process.exit(0);
}
