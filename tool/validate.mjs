// Validation des tokens eux-mêmes : références, grille 4 px, cibles tactiles, contrastes.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio } from './contrast.mjs';
import { MODES, TOKENS_DIR, px, resolve } from './tokens.mjs';

const GRID = 4;
// Familles soumises à la grille 4 px. Les filets (border.width) en sont exemptés.
const GRID_PREFIXES = ['space.', 'size.', 'radius.', 'font.lineHeight.'];
const PILL = 9999; // rayon « pilule » : seule valeur de rayon hors grille admise
// Planchers d'accessibilité pour les cibles interactives (WCAG 2.2, 2.5.8 et 2.5.5).
const MIN_SIZES = { 'size.target.min': 24, 'size.target.comfortable': 44 };

export function validateTokens(tokens, dir = TOKENS_DIR) {
  const problems = [];
  const add = (rule, token, message) => problems.push({ rule, token, message });

  for (const token of tokens.values()) {
    for (const mode of MODES) {
      try {
        resolve(tokens, token.path, mode);
      } catch (error) {
        add('reference', token.path, error.message);
      }
    }
    for (const mode of Object.keys(token.modes)) {
      if (!MODES.includes(mode)) add('mode', token.path, `Mode inconnu « ${mode} » (attendus : ${MODES.join(', ')}).`);
    }
    if (!token.type) add('type', token.path, 'Token sans $type.');
  }
  if (problems.length) return problems; // inutile d'aller plus loin si les références sont cassées

  for (const token of tokens.values()) {
    if (token.type !== 'dimension') continue;
    const value = resolve(tokens, token.path);
    const size = px(value);
    if (size === null) {
      add('unite', token.path, `Dimension attendue en px, reçu « ${value} ».`);
      continue;
    }
    const pill = token.path.startsWith('radius.') && size === PILL;
    const onGrid = GRID_PREFIXES.some((prefix) => token.path.startsWith(prefix)) && !pill;
    if (onGrid && size % GRID !== 0) {
      add('grille-4px', token.path, `${value} n'est pas un multiple de ${GRID} px.`);
    }
    if (token.path.startsWith('font.size.') && !Number.isInteger(size)) {
      add('taille-police', token.path, `${value} : taille de police entière attendue.`);
    }
  }

  for (const [path, min] of Object.entries(MIN_SIZES)) {
    if (!tokens.has(path)) {
      add('cible-tactile', path, 'Token obligatoire manquant.');
      continue;
    }
    const size = px(resolve(tokens, path));
    if (size < min) add('cible-tactile', path, `${size}px est sous le minimum d'accessibilité de ${min}px.`);
  }

  for (const size of [...tokens.keys()].filter((p) => p.startsWith('font.size.'))) {
    const pair = size.replace('font.size.', 'font.lineHeight.');
    if (!tokens.has(pair)) {
      add('interlignage', size, `Hauteur de ligne associée manquante (${pair}).`);
      continue;
    }
    const ratio = px(resolve(tokens, pair)) / px(resolve(tokens, size));
    if (ratio < 1.2) add('interlignage', pair, `Interlignage de ${ratio.toFixed(2)} trop serré (minimum 1,2).`);
  }

  for (const pair of loadContrastPairs(dir)) {
    for (const mode of MODES) {
      let ratio;
      try {
        ratio = contrastRatio(resolve(tokens, pair.fg, mode), resolve(tokens, pair.bg, mode));
      } catch (error) {
        add('contraste', pair.fg, error.message);
        break;
      }
      if (ratio < pair.min) {
        add(
          'contraste',
          pair.fg,
          `${pair.usage} : ${pair.fg} sur ${pair.bg} donne ${ratio.toFixed(2)}:1 en mode ${mode} (minimum ${pair.min}:1).`,
        );
      }
    }
  }

  return problems;
}

export function loadContrastPairs(dir = TOKENS_DIR) {
  const file = join(dir, 'contrast.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}
