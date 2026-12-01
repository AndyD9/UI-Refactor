// Export web : dist/tokens.css (variables CSS) et dist/tokens.json (valeurs résolues).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODES, ROOT, cssName, px, rawValue, resolve } from './tokens.mjs';

const REF = /^\{([^}]+)\}$/;
// Exportées en rem pour suivre la taille de texte choisie par l'utilisateur.
const REM_PREFIXES = ['font.size.', 'font.lineHeight.'];
const ROOT_FONT_SIZE = 16;

function toCss(raw, type, path) {
  if (typeof raw === 'string') {
    const ref = REF.exec(raw);
    if (ref) return `var(${cssName(ref[1])})`;
    if (REM_PREFIXES.some((prefix) => path.startsWith(prefix)) && px(raw) !== null) {
      return `${px(raw) / ROOT_FONT_SIZE}rem`;
    }
    return raw;
  }
  if (type === 'fontFamily' && Array.isArray(raw)) {
    return raw.map((family) => (/\s/.test(family) ? `"${family}"` : family)).join(', ');
  }
  if (type === 'cubicBezier' && Array.isArray(raw)) return `cubic-bezier(${raw.join(', ')})`;
  if (type === 'shadow') {
    const layers = Array.isArray(raw) ? raw : [raw];
    return layers
      .map((l) => [l.offsetX, l.offsetY, l.blur, l.spread, toCss(l.color, 'color', path)].join(' '))
      .join(', ');
  }
  return String(raw);
}

/** Variables d'une direction, limitées à un sélecteur (page de comparaison des DA). */
export function buildScopedCss(tokens, scope) {
  const all = [...tokens.values()];
  const decl = (token, mode, indent) =>
    `${indent}${cssName(token.path)}: ${toCss(rawValue(token, mode), token.type, token.path)};`;
  const dark = all.filter((t) => t.modes.dark !== undefined);
  return [
    `${scope} {`,
    ...all.map((t) => decl(t, 'light', '  ')),
    '}',
    '@media (prefers-color-scheme: dark) {',
    `  :root:not([data-theme="light"]) ${scope} {`,
    ...dark.map((t) => decl(t, 'dark', '    ')),
    '  }',
    '}',
    `:root[data-theme="dark"] ${scope} {`,
    ...dark.map((t) => decl(t, 'dark', '  ')),
    '}',
    '',
  ].join('\n');
}

export function buildCss(tokens) {
  const all = [...tokens.values()];
  const line = (token, mode, indent) =>
    `${indent}${cssName(token.path)}: ${toCss(rawValue(token, mode), token.type, token.path)};`;

  const base = all.map((t) => line(t, 'light', '  '));
  const dark = all.filter((t) => t.modes.dark !== undefined);
  const durations = all.filter((t) => t.type === 'duration');

  return [
    '/* Généré par `da build` à partir de tokens/*.json. Ne pas modifier à la main. */',
    '',
    ':root {',
    '  color-scheme: light dark;',
    ...base,
    '}',
    '',
    '@media (prefers-color-scheme: dark) {',
    '  :root:not([data-theme="light"]) {',
    ...dark.map((t) => line(t, 'dark', '    ')),
    '  }',
    '}',
    '',
    ':root[data-theme="dark"] {',
    ...dark.map((t) => line(t, 'dark', '  ')),
    '}',
    '',
    '@media (prefers-reduced-motion: reduce) {',
    '  :root {',
    ...durations.map((t) => `    ${cssName(t.path)}: 0ms;`),
    '  }',
    '}',
    '',
  ].join('\n');
}

export function buildJson(tokens) {
  const out = {};
  for (const token of tokens.values()) {
    out[token.path] = { css: cssName(token.path), type: token.type };
    for (const mode of MODES) out[token.path][mode] = resolve(tokens, token.path, mode);
  }
  return out;
}

export function writeBuild(tokens, outDir = join(ROOT, 'dist')) {
  mkdirSync(outDir, { recursive: true });
  const files = {
    'tokens.css': buildCss(tokens),
    'tokens.json': JSON.stringify(buildJson(tokens), null, 2) + '\n',
  };
  for (const [name, content] of Object.entries(files)) writeFileSync(join(outDir, name), content);
  return Object.keys(files).map((name) => join(outDir, name));
}
