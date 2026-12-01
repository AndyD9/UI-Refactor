// Chargement et résolution des tokens (format DTCG : $value, $type, $extensions).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const TOKENS_DIR = join(ROOT, 'tokens');
export const TOKEN_FILES = ['primitives.json', 'semantic.json'];
export const MODES = ['light', 'dark'];
const MODES_KEY = 'da.modes';

/** Arbres bruts, un par fichier de tokens. */
export function loadTrees(dir = TOKENS_DIR) {
  return Object.fromEntries(TOKEN_FILES.map((file) => [file, JSON.parse(readFileSync(join(dir, file), 'utf8'))]));
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Fusion profonde. Un token de la surcouche ($value) remplace entièrement celui de la base. */
export function mergeTree(base, overlay) {
  if (!isObject(base) || !isObject(overlay) || '$value' in overlay) return overlay;
  const out = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    out[key] = key in base ? mergeTree(base[key], value) : value;
  }
  return out;
}

/** Applique une surcouche { primitives, semantic } (une direction artistique) aux arbres. */
export function applyOverlay(trees, overlay = {}) {
  return {
    'primitives.json': mergeTree(trees['primitives.json'], overlay.primitives ?? {}),
    'semantic.json': mergeTree(trees['semantic.json'], overlay.semantic ?? {}),
  };
}

/** Aplatit des arbres en Map chemin -> { path, type, value, modes, source }. */
export function flatten(trees) {
  const tokens = new Map();
  for (const file of TOKEN_FILES) walk(trees[file], [], undefined, file, tokens);
  return tokens;
}

export function loadTokens(dir = TOKENS_DIR, overlay) {
  const trees = loadTrees(dir);
  return flatten(overlay ? applyOverlay(trees, overlay) : trees);
}

function walk(node, path, inheritedType, source, out) {
  const type = node.$type ?? inheritedType;
  if ('$value' in node) {
    const key = path.join('.');
    if (out.has(key)) throw new Error(`Token défini deux fois : ${key}`);
    out.set(key, {
      path: key,
      type,
      value: node.$value,
      modes: node.$extensions?.[MODES_KEY] ?? {},
      source,
    });
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    if (child && typeof child === 'object') walk(child, [...path, key], type, source, out);
  }
}

const REF = /^\{([^}]+)\}$/;

/** Valeur brute d'un token pour un mode donné (avant résolution des références). */
export function rawValue(token, mode = 'light') {
  return mode !== 'light' && token.modes[mode] !== undefined ? token.modes[mode] : token.value;
}

/** Valeur finale d'un token, toutes références suivies. */
export function resolve(tokens, path, mode = 'light', seen = []) {
  const token = tokens.get(path);
  if (!token) throw new Error(`Référence vers un token inconnu : ${path}`);
  if (seen.includes(path)) throw new Error(`Référence circulaire : ${[...seen, path].join(' -> ')}`);
  return resolveRaw(tokens, rawValue(token, mode), mode, [...seen, path]);
}

function resolveRaw(tokens, raw, mode, seen) {
  if (typeof raw === 'string') {
    const ref = REF.exec(raw);
    return ref ? resolve(tokens, ref[1], mode, seen) : raw;
  }
  if (Array.isArray(raw)) return raw.map((item) => resolveRaw(tokens, item, mode, seen));
  if (raw && typeof raw === 'object') {
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, resolveRaw(tokens, v, mode, seen)]));
  }
  return raw;
}

/** color.text.onAccent -> --color-text-on-accent */
export function cssName(path) {
  return '--' + path.replace(/\./g, '-').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** Valeur en px d'une dimension, ou null. */
export function px(value) {
  const match = /^(-?\d*\.?\d+)px$/.exec(String(value));
  return match ? Number(match[1]) : null;
}
