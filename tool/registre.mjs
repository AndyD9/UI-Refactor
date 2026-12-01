// Registre des composants (atomic design) : contrôle, proposition et validation un par un.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DA_DIR, readState, writeState } from './da.mjs';
import { buildCss } from './build.mjs';
import { buildIndex, lintText } from './lint.mjs';
import { buildRegistryHtml } from './registre-page.mjs';
import { ROOT, TOKENS_DIR, loadTokens } from './tokens.mjs';

export const REGISTRY_DIR = join(ROOT, 'registre');
export const LEVELS = ['atomes', 'molecules', 'organismes', 'ecrans'];
const today = () => new Date().toISOString().slice(0, 10);

export function loadComponents(registryDir = REGISTRY_DIR) {
  const components = [];
  for (const level of LEVELS) {
    const dir = join(registryDir, level);
    if (!existsSync(dir)) continue;
    for (const slug of readdirSync(dir).sort()) {
      const folder = join(dir, slug);
      if (!statSync(folder).isDirectory()) continue;
      const read = (name) => (existsSync(join(folder, name)) ? readFileSync(join(folder, name), 'utf8') : null);
      const css = read(`${slug}.css`);
      const fiche = read('fiche.json');
      const exemple = read('exemple.html');
      components.push({
        slug,
        level,
        folder,
        css,
        exemple,
        fiche: fiche ? JSON.parse(fiche) : null,
        empreinte: createHash('sha256').update(`${css}\n${fiche}\n${exemple}`).digest('hex').slice(0, 16),
      });
    }
  }
  return components;
}

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

function cssClasses(css) {
  const classes = new Set();
  for (const selector of stripComments(css).matchAll(/([^{}]+)\{/g)) {
    for (const m of selector[1].matchAll(/\.([A-Za-z][\w-]*)/g)) classes.add(m[1]);
  }
  return classes;
}

/** Tokens utilisés par un composant, hors variables locales. */
export function tokensUsed(component, index) {
  const names = new Set();
  for (const m of (component.css ?? '').matchAll(/var\(\s*(--[\w-]+)/g)) if (index.known.has(m[1])) names.add(m[1]);
  return [...names].sort();
}

const REQUIRED = ['nom', 'classe', 'niveau', 'role', 'variantes', 'etats', 'accessibilite', 'usage'];

/** Contrôle tout le registre. Retourne une liste de { composant, regle, message }. */
export function checkRegistry(components, index) {
  const problems = [];
  const allClasses = new Set(components.flatMap((c) => (c.css ? [...cssClasses(c.css)] : [])));
  const allSlugs = new Set(components.map((c) => c.slug));
  for (const slug of allSlugs) allClasses.add(slug); // la classe racine peut ne porter aucun style
  const bySlug = Object.fromEntries(components.map((c) => [c.slug, c]));
  // Tout ce qu'un composant embarque : ses composants déclarés, et les leurs.
  const closure = (slug, seen = new Set()) => {
    for (const part of bySlug[slug]?.fiche?.compose ?? []) {
      if (!seen.has(part)) closure(part, seen.add(part));
    }
    return seen;
  };
  // Un identifiant ne sert qu'une fois par exemple : deux id identiques cassent les liens d'accessibilité.
  for (const c of components) {
    const seen = new Set();
    for (const m of (c.exemple ?? '').matchAll(/\bid\s*=\s*"([^"]+)"/g)) {
      if (seen.has(m[1])) problems.push({ composant: c.slug, regle: 'id-duplique', message: `exemple.html répète l'identifiant « ${m[1]} ».` });
      seen.add(m[1]);
    }
    for (const m of (c.exemple ?? '').matchAll(/\b(for|aria-labelledby|aria-describedby)\s*=\s*"([^"]+)"/g)) {
      for (const id of m[2].split(/\s+/).filter(Boolean)) {
        if (!seen.has(id)) problems.push({ composant: c.slug, regle: 'reference-cassee', message: `exemple.html : ${m[1]}="${id}" ne désigne aucun élément.` });
      }
    }
  }
  const localVars = new Set();
  for (const c of components) {
    for (const m of (c.css ?? '').matchAll(/(?:^|[;{\s])(--[\w-]+)\s*:/g)) localVars.add(m[1]);
  }

  for (const c of components) {
    const add = (regle, message) => problems.push({ composant: c.slug, regle, message });
    if (!c.css) add('fichier-manquant', `${c.slug}.css est absent.`);
    if (!c.fiche) add('fichier-manquant', 'fiche.json est absente.');
    if (!c.exemple) add('fichier-manquant', 'exemple.html est absent.');
    if (!c.css || !c.fiche || !c.exemple) continue;

    for (const field of REQUIRED) {
      const value = c.fiche[field];
      if (value === undefined || (Array.isArray(value) && !value.length)) add('fiche-incomplete', `Champ « ${field} » manquant ou vide.`);
    }
    if (!c.fiche.usage?.quand?.length || !c.fiche.usage?.eviter?.length) {
      add('fiche-incomplete', 'La fiche doit dire quand utiliser le composant et quand l\'éviter.');
    }
    if (c.fiche.classe !== c.slug) add('nommage', `La classe « ${c.fiche.classe} » doit porter le nom du dossier « ${c.slug} ».`);

    for (const p of lintText(c.css, `${c.slug}.css`, index, localVars).problems) {
      add(p.rule, `${c.slug}.css:${p.line} ${p.message}`);
    }
    for (const p of lintText(c.exemple, 'exemple.html', index, localVars).problems) {
      add(p.rule, `exemple.html:${p.line} ${p.message}`);
    }

    // Un composant ne style que ses propres classes : pas d'effet de bord sur les autres.
    for (const name of cssClasses(c.css)) {
      if (name !== c.slug && !name.startsWith(`${c.slug}__`) && !name.startsWith(`${c.slug}--`)) {
        add('nommage', `La classe « .${name} » ne commence pas par « ${c.slug} ».`);
      }
    }
    // Les exemples n'utilisent que des classes du registre.
    for (const attr of c.exemple.matchAll(/\bclass\s*=\s*"([^"]*)"/g)) {
      for (const name of attr[1].split(/\s+/).filter(Boolean)) {
        if (!allClasses.has(name)) add('classe-inconnue', `exemple.html utilise « .${name} », absente du registre.`);
      }
    }
    if (!new RegExp(`class\\s*=\\s*"[^"]*\\b${c.slug}\\b`).test(c.exemple)) {
      add('exemple', 'exemple.html ne montre pas le composant.');
    }
    if (c.fiche.interactif) {
      if (!c.css.includes(':focus-visible')) add('focus-visible', 'Composant interactif sans style :focus-visible.');
      if (!/--size-(target|control)-/.test(c.css)) add('cible-tactile', 'Composant interactif sans hauteur minimale issue des tokens --size-target-* ou --size-control-*.');
    }
    // Molécules et organismes se composent d'éléments de niveau inférieur déclarés dans « compose ».
    if (c.level !== 'atomes') {
      const lower = new Set(components.filter((o) => LEVELS.indexOf(o.level) < LEVELS.indexOf(c.level)).map((o) => o.slug));
      if (!c.fiche.compose?.length) add('composition', 'La fiche doit lister dans « compose » les composants utilisés.');
      const declared = new Set(c.fiche.compose ?? []);
      const used = new Set();
      for (const attr of c.exemple.matchAll(/\bclass\s*=\s*"([^"]*)"/g)) {
        for (const name of attr[1].split(/\s+/).filter(Boolean)) used.add(name.split(/__|--/)[0]);
      }
      for (const part of declared) {
        if (!lower.has(part)) add('composition', `« ${part} » n'est pas un composant de niveau inférieur du registre.`);
        else if (!used.has(part)) add('composition', `« ${part} » est déclaré dans « compose » mais absent de l'exemple.`);
      }
      const embedded = closure(c.slug);
      for (const part of used) {
        if (part !== c.slug && !embedded.has(part) && allSlugs.has(part)) {
          add('composition', `L'exemple utilise « ${part} » sans le déclarer dans « compose ».`);
        }
      }
    }
  }
  return problems;
}

/** Propose le design system : contrôle le registre et génère la page de validation. */
export function proposeDs({ registryDir = REGISTRY_DIR, daDir = DA_DIR, tokensDir = TOKENS_DIR, outDir = join(ROOT, 'dist') } = {}) {
  const state = readState(daDir);
  if (state.da.statut !== 'validee') {
    throw new Error('La DA n\'est pas validée : le design system ne peut pas être proposé avant.');
  }
  const tokens = loadTokens(tokensDir);
  const index = buildIndex(tokens);
  const components = loadComponents(registryDir);
  if (!components.length) throw new Error('Le registre est vide.');
  const problems = checkRegistry(components, index);
  if (problems.length) return { ok: false, problems, components };

  const previous = state.designSystem.composants ?? {};
  const composants = {};
  for (const c of components) {
    const before = previous[c.slug];
    composants[c.slug] =
      before?.statut === 'valide' && before.empreinte === c.empreinte
        ? before
        : { statut: 'propose', niveau: c.level, empreinte: c.empreinte };
  }
  const allValid = Object.values(composants).every((c) => c.statut === 'valide');
  state.designSystem = { statut: allValid ? 'valide' : 'propose', composants };
  writeState(state, daDir);

  const pageDir = join(outDir, 'registre');
  mkdirSync(pageDir, { recursive: true });
  writeFileSync(join(outDir, 'tokens.css'), buildCss(tokens));
  writeFileSync(
    join(outDir, 'composants.css'),
    '/* Généré par `da proposer-ds` à partir de registre/. Ne pas modifier à la main. */\n\n' +
      components.map((c) => `/* ${c.level} : ${c.slug} */\n${c.css}`).join('\n'),
  );
  const page = join(pageDir, 'index.html');
  writeFileSync(
    page,
    buildRegistryHtml(
      components.map((c) => ({ ...c, statut: composants[c.slug].statut, tokens: tokensUsed(c, index) })),
      { da: state.da },
    ),
  );
  return { ok: true, problems, components, composants, page };
}

/** Valide des composants proposés. « tous » valide tout ce qui est proposé. */
export function validateComponents(slugs, options = {}) {
  const { registryDir = REGISTRY_DIR, daDir = DA_DIR } = options;
  const state = readState(daDir);
  const known = state.designSystem.composants;
  if (!known) throw new Error('Aucun composant proposé : lancer d\'abord « da proposer-ds ».');
  const current = Object.fromEntries(loadComponents(registryDir).map((c) => [c.slug, c]));
  const targets = slugs.includes('tous') ? Object.keys(known).filter((s) => known[s].statut !== 'valide') : slugs;

  for (const slug of targets) {
    if (!known[slug]) throw new Error(`Composant inconnu « ${slug} » (proposés : ${Object.keys(known).join(', ')}).`);
    if (current[slug]?.empreinte !== known[slug].empreinte) {
      throw new Error(`« ${slug} » a changé depuis sa proposition : relancer « da proposer-ds » et le revoir.`);
    }
  }
  for (const slug of targets) known[slug] = { ...known[slug], statut: 'valide', date: today() };
  writeState(state, daDir);
  proposeDs(options); // régénère la page avec les nouveaux statuts
  return targets;
}
