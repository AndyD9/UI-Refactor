import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildCss } from '../tool/build.mjs';
import { contrastRatio } from '../tool/contrast.mjs';
import { buildIndex, lintPaths, lintText } from '../tool/lint.mjs';
import { ROOT, loadTokens } from '../tool/tokens.mjs';
import { validateTokens } from '../tool/validate.mjs';

const tokens = loadTokens();
const index = buildIndex(tokens);
const rules = (text, file = 'x.css') => lintText(text, file, index).problems.map((p) => p.rule);

test('contraste : noir sur blanc vaut 21:1', () => {
  assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
  assert.equal(contrastRatio('#fff', '#ffffff'), 1);
});

test('les tokens du dépôt sont valides', () => {
  assert.deepEqual(validateTokens(tokens), []);
});

test('la validation refuse un espacement hors grille et un contraste trop faible', () => {
  const broken = new Map(tokens);
  broken.set('space.3', { ...tokens.get('space.3'), value: '13px' });
  broken.set('color.text.muted', { ...tokens.get('color.text.muted'), value: '{color.palette.neutral.300}' });
  const found = validateTokens(broken).map((p) => p.rule);
  assert.ok(found.includes('grille-4px'));
  assert.ok(found.includes('contraste'));
});

test("l'export CSS couvre le mode sombre, le rem et la réduction des animations", () => {
  const css = buildCss(tokens);
  assert.match(css, /--space-4: 16px;/);
  assert.match(css, /--font-size-md: 1rem;/);
  assert.match(css, /--color-text-default: var\(--color-palette-neutral-900\);/);
  assert.match(css, /:root\[data-theme="dark"\] \{\n  --color-bg-default: var\(--color-palette-neutral-950\);/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*--duration-base: 0ms;/);
});

test('les exemples conformes passent le lint', () => {
  const result = lintPaths([join(ROOT, 'examples/conforme')], index);
  assert.equal(result.fileCount, 2);
  assert.deepEqual(result.problems, []);
});

test('le CSS non conforme déclenche chaque règle attendue', () => {
  const { problems, ignored } = lintPaths([join(ROOT, 'examples/non-conforme/derive.css')], index);
  const found = new Set(problems.map((p) => p.rule));
  for (const rule of [
    'dimension-en-dur',
    'couleur-en-dur',
    'typo-hors-token',
    'duree-en-dur',
    'token-primitif',
    'token-inconnu',
    'focus-visible',
    'derogation-sans-raison',
  ]) {
    assert.ok(found.has(rule), `règle manquante : ${rule}`);
  }
  assert.equal(ignored, 1, 'la dérogation motivée doit être comptée');
  assert.ok(!problems.some((p) => p.message.includes('317px')));
});

test('le JSX non conforme déclenche les règles de balisage', () => {
  const { problems } = lintPaths([join(ROOT, 'examples/non-conforme/Derive.tsx')], index);
  const found = new Set(problems.map((p) => p.rule));
  for (const rule of ['clic-non-semantique', 'img-alt', 'valeur-arbitraire', 'tabindex-positif', 'couleur-en-dur', 'dimension-en-dur']) {
    assert.ok(found.has(rule), `règle manquante : ${rule}`);
  }
  assert.equal(problems.filter((p) => p.message.includes('#7c3aed')).length, 1);
});

test('les messages proposent le bon token', () => {
  const messages = (css) => lintText(css, 'x.css', index).problems.map((p) => p.message);
  assert.match(messages('a { padding: 16px; }')[0], /utiliser var\(--space-4\)/);
  assert.match(messages('a { margin: -8px; }')[0], /calc\(-1 \* var\(--space-2\)\)/);
  assert.match(messages('a { padding: 13px; }')[0], /hors de la grille 4 px.*--space-3.*--space-4/);
  assert.match(messages('a { border-radius: 0.5rem; }')[0], /var\(--radius-md\)/);
  assert.match(messages('a { font-size: 14px; }')[0], /var\(--font-size-sm\)/);
});

test('ce qui est légitime ne déclenche rien', () => {
  assert.deepEqual(rules('@media (min-width: 768px) { a { margin: 0 auto; width: 100%; } }'), []);
  assert.deepEqual(rules('a { background: url("img/fond-#fff-12px.png") transparent; color: currentColor; }'), []);
  assert.deepEqual(rules('a:focus:not(:focus-visible) { outline: none; }'), []);
  assert.deepEqual(rules('a { --local: var(--space-2); padding: calc(var(--space-2) * 2); }'), []);
  assert.deepEqual(rules('<html lang="fr"><img alt="" src="a.png"><button onclick="f()">OK</button></html>', 'x.html'), []);
});

test('les styles en ligne et les blocs <style> du HTML sont vérifiés', () => {
  const html = '<html lang="fr">\n<style>\n.a { color: #123456; }\n</style>\n<p style="margin: 7px">x</p>\n</html>';
  const { problems } = lintText(html, 'x.html', index);
  assert.deepEqual(problems.map((p) => [p.line, p.rule]), [[3, 'couleur-en-dur'], [5, 'dimension-en-dur']]);
});

// --- Parcours de validation de la DA ---
import { cpSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { loadDirections, propose, readState, validateDa, validateDirections } from '../tool/da.mjs';

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'fil-da-'));
  cpSync(join(ROOT, 'tokens'), join(dir, 'tokens'), { recursive: true });
  cpSync(join(ROOT, 'da/directions'), join(dir, 'da/directions'), { recursive: true });
  return { tokensDir: join(dir, 'tokens'), daDir: join(dir, 'da'), outDir: join(dir, 'dist') };
}

test('chaque direction proposée respecte la grille et les contrastes', () => {
  const report = validateDirections(loadDirections());
  assert.equal(Object.keys(report).length, 3);
  for (const [slug, problems] of Object.entries(report)) assert.deepEqual(problems, [], slug);
});

test('on ne peut pas valider une DA avant de l\'avoir proposée', () => {
  const dirs = sandbox();
  assert.throws(() => validateDa('marche', dirs), /Aucune proposition en cours/);
});

test('proposer puis valider fige la direction dans les tokens', () => {
  const dirs = sandbox();
  const result = propose(dirs);
  assert.ok(result.ok);
  assert.ok(existsSync(result.page));
  assert.equal(readState(dirs.daDir).da.statut, 'proposee');
  assert.throws(() => validateDa('inconnue', dirs), /Direction inconnue/);

  validateDa('marche', dirs);
  const state = readState(dirs.daDir);
  assert.deepEqual([state.da.statut, state.da.choix, state.designSystem.statut], ['validee', 'marche', 'a-proposer']);
  const frozen = loadTokens(dirs.tokensDir);
  assert.equal(frozen.get('color.palette.accent.600').value, '#2f6b35');
  assert.deepEqual(validateTokens(frozen, dirs.tokensDir), []);
  assert.match(readFileSync(join(dirs.daDir, 'da.md'), 'utf8'), /Direction artistique : Marché/);
  assert.throws(() => validateDa('elan', dirs), /déjà validée/);
  assert.throws(() => propose(dirs), /déjà validée/);
});

// --- Registre des composants ---
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { checkRegistry, loadComponents, proposeDs, validateComponents } from '../tool/registre.mjs';

function registrySandbox() {
  const dirs = sandbox();
  cpSync(join(ROOT, 'registre'), join(dirs.daDir, '..', 'registre'), { recursive: true });
  return { ...dirs, registryDir: join(dirs.daDir, '..', 'registre') };
}

test('tous les composants du registre sont conformes', () => {
  const components = loadComponents();
  assert.ok(components.length >= 9);
  assert.deepEqual(checkRegistry(components, index), []);
});

test('le design system ne peut pas être proposé avant la validation de la DA', () => {
  const dirs = registrySandbox();
  assert.throws(() => proposeDs(dirs), /DA n'est pas validée/);
});

test('un composant validé repasse à valider dès qu\'il est modifié', () => {
  const dirs = registrySandbox();
  writeFileSync(join(dirs.daDir, 'etat.json'), JSON.stringify({ da: { statut: 'validee', choix: 'marche' }, designSystem: { statut: 'a-proposer' } }));
  assert.throws(() => validateComponents(['bouton'], dirs), /Aucun composant proposé/);

  assert.ok(proposeDs(dirs).ok);
  assert.deepEqual(validateComponents(['bouton'], dirs), ['bouton']);
  assert.equal(readState(dirs.daDir).designSystem.composants.bouton.statut, 'valide');
  assert.equal(readState(dirs.daDir).designSystem.statut, 'propose');

  const css = join(dirs.registryDir, 'atomes/bouton/bouton.css');
  appendFileSync(css, '\n.bouton--large { padding: 0 var(--space-8); }\n');
  assert.throws(() => validateComponents(['bouton'], dirs), /a changé depuis sa proposition/);
  proposeDs(dirs);
  assert.equal(readState(dirs.daDir).designSystem.composants.bouton.statut, 'propose');

  validateComponents(['tous'], dirs);
  assert.equal(readState(dirs.daDir).designSystem.statut, 'valide');
});

test('le registre refuse un composant qui dérive', () => {
  const dirs = registrySandbox();
  const folder = join(dirs.registryDir, 'atomes/carte-promo');
  mkdirSync(folder);
  writeFileSync(join(folder, 'carte-promo.css'), '.carte-promo { background: linear-gradient(#7c3aed, #ec4899); padding: 13px; }\n.bouton { color: var(--color-text-default); }\n');
  writeFileSync(join(folder, 'exemple.html'), '<div class="carte-promo glow">Promo</div>\n');
  writeFileSync(join(folder, 'fiche.json'), JSON.stringify({ nom: 'Carte promo', classe: 'carte-promo', niveau: 'atome', interactif: true, role: 'x', variantes: [], etats: ['Repos'], accessibilite: ['x'], usage: { quand: ['x'], eviter: [] } }));
  const found = new Set(checkRegistry(loadComponents(dirs.registryDir), index).filter((p) => p.composant === 'carte-promo').map((p) => p.regle));
  for (const rule of ['couleur-en-dur', 'dimension-en-dur', 'nommage', 'classe-inconnue', 'fiche-incomplete', 'focus-visible', 'cible-tactile']) {
    assert.ok(found.has(rule), `règle manquante : ${rule}`);
  }
});

test('une molécule ne peut utiliser que les composants qu\'elle déclare', () => {
  const dirs = registrySandbox();
  const fiche = join(dirs.registryDir, 'molecules/champ/fiche.json');
  const data = JSON.parse(readFileSync(fiche, 'utf8'));
  data.compose = ['libelle', 'saisie', 'pastille', 'resume-jour'];
  writeFileSync(fiche, JSON.stringify(data));
  const messages = checkRegistry(loadComponents(dirs.registryDir), index).filter((p) => p.composant === 'champ' && p.regle === 'composition').map((p) => p.message);
  assert.equal(messages.length, 3);
  assert.ok(messages.some((m) => /« icone » sans le déclarer/.test(m)));
  assert.ok(messages.some((m) => /« pastille » est déclaré/.test(m)));
  assert.ok(messages.some((m) => /« resume-jour » n'est pas un composant de niveau inférieur/.test(m)));
});

test('le registre refuse les identifiants répétés et les références cassées', () => {
  const dirs = registrySandbox();
  const file = join(dirs.registryDir, 'molecules/champ/exemple.html');
  writeFileSync(file, readFileSync(file, 'utf8').replace('id="champ-objectif"', 'id="champ-quantite"'));
  const found = checkRegistry(loadComponents(dirs.registryDir), index).filter((p) => p.composant === 'champ').map((p) => p.regle);
  assert.deepEqual(found.sort(), ['id-duplique', 'reference-cassee']);
});

test('un organisme peut utiliser les atomes embarqués par ses molécules', () => {
  const components = loadComponents();
  const screen = components.find((c) => c.slug === 'ecran-jour');
  assert.equal(screen.level, 'ecrans');
  assert.ok(!screen.fiche.compose.includes('anneau'));
  assert.match(screen.exemple, /class="anneau"/);
  assert.deepEqual(checkRegistry(components, index).filter((p) => p.composant === 'ecran-jour'), []);
});

// --- Hook Claude Code ---
import { checkFile } from '../tool/hook.mjs';

test('le hook laisse passer un composant conforme et ignore ce qui ne le concerne pas', () => {
  assert.deepEqual(checkFile(join(ROOT, 'registre/atomes/bouton/bouton.css')), { problems: [], notes: [] });
  assert.deepEqual(checkFile(join(ROOT, 'README.md')), { problems: [], notes: [] });
  assert.deepEqual(checkFile(join(ROOT, 'examples/non-conforme/derive.css')), { problems: [], notes: [] });
  assert.deepEqual(checkFile(join(ROOT, 'dist/tokens.css')), { problems: [], notes: [] });
  assert.deepEqual(checkFile('/tmp/ailleurs.css'), { problems: [], notes: [] });
});

test('le hook rappelle que les tokens portent la DA validée', () => {
  const result = checkFile(join(ROOT, 'tokens/semantic.json'));
  assert.deepEqual(result.problems, []);
  assert.match(result.notes[0], /DA validée/);
});
