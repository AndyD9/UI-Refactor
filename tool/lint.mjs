// Linter de code source : refuse tout ce qui sort du contrat de tokens.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { cssName, px, resolve } from './tokens.mjs';

const CSS_EXT = new Set(['.css', '.scss', '.less']);
const MARKUP_EXT = new Set(['.html', '.htm', '.vue', '.svelte', '.astro']);
const JSX_EXT = new Set(['.jsx', '.tsx']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', '.git', '.next', '.nuxt', '.svelte-kit']);

const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;
const COLOR_FN = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/gi;
const NAMED_COLOR =
  /\b(?:white|black|red|green|blue|yellow|orange|purple|violet|pink|gr[ae]y|silver|navy|teal|cyan|magenta|indigo|gold|brown|beige|ivory|coral|salmon|crimson|lime|olive|maroon|aqua|fuchsia|tomato|turquoise|lavender|khaki)\b/gi;
const COLOR_PROP = /color|background|border|outline|shadow|fill|stroke|decoration|caret/;
const LENGTH = /(?<![\w.#-])(-?\d*\.?\d+)(px|rem|em|pt)\b/g;
const TIME = /(?<![\w.#-])(\d*\.?\d+)(ms|s)\b/g;
const TYPO_PROPS = new Set(['font-family', 'font-size', 'font-weight', 'line-height']);
const CSS_WIDE = /^(inherit|initial|unset|revert|revert-layer)$/i;
const UNITLESS_JS = new Set(['opacity', 'zIndex', 'flex', 'flexGrow', 'flexShrink', 'order', 'aspectRatio', 'scale']);
const NON_SEMANTIC_CLICK = new Set(['div', 'span', 'li', 'p', 'section', 'article', 'td', 'tr', 'img']);

const blank = (text) => text.replace(/[^\n]/g, ' ');

/** Index des tokens utile au linter : noms connus et valeurs px par famille. */
export function buildIndex(tokens) {
  const known = new Set();
  const byCategory = {};
  for (const token of tokens.values()) {
    known.add(cssName(token.path));
    if (token.type !== 'dimension') continue;
    const size = px(resolve(tokens, token.path));
    if (size === null) continue;
    const category = token.path.startsWith('font.') ? token.path.split('.').slice(0, 2).join('.') : token.path.split('.')[0];
    (byCategory[category] ??= []).push({ name: cssName(token.path), px: size });
  }
  return { known, byCategory };
}

function categoriesFor(prop) {
  if (prop === 'font-size') return ['font.size'];
  if (prop === 'line-height') return ['font.lineHeight'];
  if (prop === 'outline-offset') return ['space'];
  if (/radius/.test(prop)) return ['radius'];
  if (/^(border|outline|stroke)/.test(prop) && !/spacing/.test(prop)) return ['border'];
  if (/(^|-)(width|height|size|basis)$/.test(prop)) return ['size', 'space'];
  return ['space'];
}

function lengthMessage(raw, value, unit, prop, index) {
  if (unit === 'pt') return `Valeur en dur ${raw} : utiliser un token.`;
  const target = Math.abs(unit === 'px' ? value : value * 16);
  const categories = categoriesFor(prop);
  const candidates = categories.flatMap((c) => index.byCategory[c] ?? []);
  const exact = candidates.find((c) => c.px === target);
  if (exact) {
    const usage = value < 0 ? `calc(-1 * var(${exact.name}))` : `var(${exact.name})`;
    return `Valeur en dur ${raw} : utiliser ${usage}.`;
  }
  const nearest = [...candidates]
    .sort((a, b) => Math.abs(a.px - target) - Math.abs(b.px - target))
    .slice(0, 2)
    .sort((a, b) => a.px - b.px)
    .map((c) => `var(${c.name}) (${c.px}px)`)
    .join(' ou ');
  const offGrid = categories.includes('space') && target % 4 !== 0;
  const reason = offGrid ? `${raw} est hors de la grille 4 px` : `Valeur en dur ${raw} sans token correspondant`;
  return nearest ? `${reason} : utiliser ${nearest}.` : `${reason}.`;
}

/** Découpe du CSS en déclarations, avec la chaîne de sélecteurs englobante. */
function* declarations(css) {
  const selectors = [];
  let start = 0;
  let paren = 0;
  let quote = null;
  const emit = function* (from, to) {
    const chunk = css.slice(from, to);
    const colon = chunk.indexOf(':');
    if (colon === -1) return;
    const prop = chunk.slice(0, colon).trim();
    if (!/^(--|\$)?[\w-]+$/.test(prop)) return;
    yield {
      prop,
      value: chunk.slice(colon + 1),
      propOffset: from + chunk.indexOf(prop),
      valueOffset: from + colon + 1,
      selector: selectors.join(' '),
    };
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') paren++;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (paren) continue;
    else if (c === '{') {
      selectors.push(css.slice(start, i).trim());
      start = i + 1;
    } else if (c === ';') {
      yield* emit(start, i);
      start = i + 1;
    } else if (c === '}') {
      yield* emit(start, i);
      selectors.pop();
      start = i + 1;
    }
  }
  yield* emit(start, css.length);
}

function checkDeclaration(decl, base, ctx) {
  const prop = decl.prop.toLowerCase();
  const at = (i) => base + decl.valueOffset + i;
  const masked = decl.value
    .replace(/url\([^)]*\)/gi, blank)
    .replace(/(["'])(?:\\.|(?!\1)[^\\])*\1/g, blank);
  let found = 0;
  const report = (offset, rule, message) => {
    found++;
    ctx.report(offset, rule, message);
  };

  for (const m of masked.matchAll(/var\(\s*(--[\w-]+)/g)) {
    const name = m[1];
    const offset = at(m.index + m[0].indexOf('--'));
    if (name.startsWith('--color-palette-')) {
      report(offset, 'token-primitif', `${name} est une couleur de palette : utiliser un token sémantique (--color-text-*, --color-bg-*, …).`);
    } else if (!ctx.known.has(name)) {
      report(offset, 'token-inconnu', `${name} n'existe pas dans les tokens. L'ajouter dans tokens/ ou utiliser un token existant.`);
    }
  }

  const literal = masked.replace(/--[\w-]+/g, blank);

  for (const m of literal.matchAll(HEX)) {
    report(at(m.index), 'couleur-en-dur', `Couleur en dur ${m[0]} : utiliser un token sémantique.`);
  }
  for (const m of literal.matchAll(COLOR_FN)) {
    report(at(m.index), 'couleur-en-dur', `Couleur construite avec ${m[0]}…) : utiliser un token sémantique.`);
  }
  if (COLOR_PROP.test(prop)) {
    for (const m of literal.matchAll(NAMED_COLOR)) {
      report(at(m.index), 'couleur-en-dur', `Couleur nommée « ${m[0]} » : utiliser un token sémantique.`);
    }
  }
  for (const m of literal.matchAll(LENGTH)) {
    const value = Number(m[1]);
    if (value === 0) continue;
    report(at(m.index), 'dimension-en-dur', lengthMessage(m[0], value, m[2], prop, ctx));
  }
  if (/^(transition|animation)/.test(prop)) {
    for (const m of literal.matchAll(TIME)) {
      if (Number(m[1]) === 0) continue;
      report(at(m.index), 'duree-en-dur', `Durée en dur ${m[0]} : utiliser var(--duration-*), neutralisé si l'utilisateur réduit les animations.`);
    }
  }
  if (/^outline(-style|-width)?$/.test(prop) && /^\s*(none|0)\s*(!important)?\s*$/i.test(decl.value)) {
    if (!/:not\(\s*:focus-visible\s*\)/.test(decl.selector)) {
      report(at(0), 'focus-visible', 'Le focus est masqué : garder un indicateur visible (outline avec --color-focus-ring) ou cibler :focus:not(:focus-visible).');
    }
  }
  if (!found && prop === 'font' && !CSS_WIDE.test(decl.value.trim())) {
    report(at(0), 'typo-hors-token', 'Raccourci « font » : utiliser font-family, font-size, font-weight et line-height avec leurs tokens.');
  }
  if (!found && TYPO_PROPS.has(prop)) {
    const value = decl.value.trim();
    if (!/var\(/.test(value) && !CSS_WIDE.test(value)) {
      report(at(0), 'typo-hors-token', `${prop}: ${value} : utiliser un token --font-*.`);
    }
  }
}

function lintCss(css, base, ctx) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, blank);
  for (const decl of declarations(clean)) checkDeclaration(decl, base, ctx);
}

/** Fin d'une balise ouvrante, en ignorant les « > » dans les chaînes et les accolades JSX. */
function tagEnd(text, from) {
  let brace = 0;
  let quote = null;
  const limit = Math.min(text.length, from + 5000);
  for (let i = from; i < limit; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') brace++;
    else if (c === '}') brace--;
    else if (c === '>' && brace <= 0) return i;
  }
  return -1;
}

const kebab = (name) => name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

function lintJsStyle(body, base, ctx) {
  const entry = /([A-Za-z_$][\w$]*)\s*:\s*("[^"]*"|'[^']*'|`[^`]*`|[^,}\n]+)/g;
  for (const m of body.matchAll(entry)) {
    const [, key, rawValue] = m;
    const valueStart = m.index + m[0].length - rawValue.length;
    const value = rawValue.trim();
    let css;
    if (/^["'`]/.test(value)) css = value.slice(1, -1);
    else if (/^-?\d*\.?\d+$/.test(value)) {
      if (UNITLESS_JS.has(key) || Number(value) === 0) continue;
      css = key === 'fontWeight' || key === 'lineHeight' ? value : `${value}px`;
    } else continue; // expression : rien à vérifier statiquement
    const pad = /^["'`]/.test(value) ? 1 : 0;
    checkDeclaration({ prop: kebab(key), value: css, valueOffset: valueStart + pad, selector: '' }, base, ctx);
  }
}

function lintMarkup(text, ext, ctx) {
  const jsx = JSX_EXT.has(ext);
  let clean = text.replace(/<!--[\s\S]*?-->/g, blank);
  if (jsx) {
    clean = clean.replace(/\/\*[\s\S]*?\*\//g, blank);
  } else {
    for (const m of clean.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      lintCss(m[1], m.index + m[0].indexOf('>') + 1, ctx);
    }
    clean = clean.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, (block) => {
      const open = block.indexOf('>') + 1;
      return block.slice(0, open) + blank(block.slice(open));
    });
  }

  for (const m of clean.matchAll(/<([A-Za-z][\w.-]*)(?=[\s/>])/g)) {
    const end = tagEnd(clean, m.index);
    if (end === -1) continue;
    const name = m[1];
    const tag = name.toLowerCase();
    const attrs = clean.slice(m.index + m[0].length, end);
    const attrsBase = m.index + m[0].length;

    if (name === 'img' && !/\balt\s*=/.test(attrs) && !attrs.includes('{...')) {
      ctx.report(m.index, 'img-alt', 'Image sans attribut alt (alt="" si elle est décorative).');
    }
    if (tag === 'html' && !jsx && !/\blang\s*=/.test(attrs)) {
      ctx.report(m.index, 'html-lang', 'Balise <html> sans attribut lang.');
    }
    const tabindex = /\btabindex\s*=\s*["'{]?\s*[1-9]/i.exec(attrs);
    if (tabindex) {
      ctx.report(attrsBase + tabindex.index, 'tabindex-positif', "tabindex positif : il casse l'ordre de navigation au clavier. Utiliser 0 ou -1.");
    }
    if (NON_SEMANTIC_CLICK.has(name) && /\b(on:?click|@click)\s*=/i.test(attrs) && !/\brole\s*=/.test(attrs)) {
      ctx.report(m.index, 'clic-non-semantique', `<${name}> cliquable : utiliser un <button> ou un <a>, accessibles au clavier.`);
    }
    for (const a of attrs.matchAll(/(?<![\w-])[\w:/.-]*-\[([^\]\s]+)\]/g)) {
      if (/var\(--/.test(a[1]) || !/#[0-9a-f]{3,8}\b|\d(px|rem|em)\b|rgb|hsl/i.test(a[1])) continue;
      ctx.report(attrsBase + a.index, 'valeur-arbitraire', `Classe à valeur arbitraire « ${a[0]} » : utiliser une classe ou un token du système.`);
    }
    for (const s of attrs.matchAll(/\bstyle\s*=\s*"([^"]*)"/g)) {
      lintCss(s[1], attrsBase + s.index + s[0].indexOf('"') + 1, ctx);
    }
    for (const s of attrs.matchAll(/\bstyle\s*=\s*\{\{([\s\S]*?)\}\}/g)) {
      lintJsStyle(s[1], attrsBase + s.index + s[0].indexOf('{{') + 2, ctx);
    }
  }

  if (jsx) {
    for (const m of clean.matchAll(/(["'`])(#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4}))\1/gi)) {
      if (ctx.reportedAt(m.index + 1)) continue;
      ctx.report(m.index + 1, 'couleur-en-dur', `Couleur en dur ${m[2]} : utiliser un token sémantique.`);
    }
  }
}

function collectFiles(target, out) {
  if (!existsSync(target)) return;
  const stat = statSync(target);
  if (stat.isDirectory()) {
    for (const name of readdirSync(target).sort()) {
      if (SKIP_DIRS.has(name) || name.startsWith('.')) continue;
      collectFiles(join(target, name), out);
    }
  } else if (isLintable(target)) out.push(target);
}

export function isLintable(file) {
  const ext = extname(file).toLowerCase();
  return CSS_EXT.has(ext) || MARKUP_EXT.has(ext) || JSX_EXT.has(ext);
}

/** Lint d'un texte. Retourne { problems, ignored }. */
export function lintText(text, file, index, localVars = new Set()) {
  const ext = extname(file).toLowerCase();
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
  const locate = (offset) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, col: offset - lineStarts[lo] + 1 };
  };

  // Dérogations : « da-ignore: raison » couvre sa ligne et la suivante. La raison est obligatoire.
  const problems = [];
  const ignoredLines = new Set();
  text.split('\n').forEach((content, i) => {
    const m = /da-ignore\b:?(.*)/.exec(content);
    if (!m) return;
    const reason = m[1].replace(/(\*\/|-->|\})\s*$/g, '').trim();
    if (!reason) {
      problems.push({ file, line: i + 1, col: m.index + 1, rule: 'derogation-sans-raison', message: 'da-ignore doit être suivi d\'une raison : « da-ignore: pourquoi ».' });
      return;
    }
    ignoredLines.add(i + 1).add(i + 2);
  });

  let ignored = 0;
  const seen = new Set();
  const ctx = {
    known: new Set([...index.known, ...localVars]),
    byCategory: index.byCategory,
    reportedAt: (offset) => seen.has(offset),
    report(offset, rule, message) {
      seen.add(offset);
      const { line, col } = locate(offset);
      if (ignoredLines.has(line)) ignored++;
      else problems.push({ file, line, col, rule, message });
    },
  };

  if (CSS_EXT.has(ext)) lintCss(text, 0, ctx);
  else lintMarkup(text, ext, ctx);

  problems.sort((a, b) => a.line - b.line || a.col - b.col);
  return { problems, ignored };
}

/** Lint de fichiers ou dossiers. */
export function lintPaths(paths, index) {
  const files = [];
  for (const target of paths) collectFiles(target, files);
  const sources = files.map((file) => ({ file, text: readFileSync(file, 'utf8') }));

  // Variables CSS déclarées localement : autorisées, leur valeur est vérifiée comme le reste.
  const localVars = new Set();
  for (const { text } of sources) {
    for (const m of text.matchAll(/(?:^|[;{\s"'])(--[\w-]+)\s*:/g)) localVars.add(m[1]);
  }

  const problems = [];
  let ignored = 0;
  for (const { file, text } of sources) {
    const result = lintText(text, file, index, localVars);
    problems.push(...result.problems);
    ignored += result.ignored;
  }
  return { problems, ignored, fileCount: files.length };
}
