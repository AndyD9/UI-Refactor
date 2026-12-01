// Page du registre : chaque composant avec ses exemples, sa fiche et son statut de validation.

const esc = (text) =>
  String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const LEVEL_TITLES = { atomes: 'Atomes', molecules: 'Molécules', organismes: 'Organismes', ecrans: 'Écrans' };
const list = (items) => `<ul class="reg-fiche__liste">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;

/** Rend les identifiants d'un exemple uniques sur la page du registre. */
function scopeIds(html, slug) {
  return html.replace(/\b(id|for|aria-labelledby|aria-describedby)="([^"]+)"/g, (_, attr, value) =>
    `${attr}="${value.split(/\s+/).map((id) => `ex-${slug}-${id}`).join(' ')}"`,
  );
}

function card(c) {
  const f = c.fiche;
  const valid = c.statut === 'valide';
  return `
      <article class="reg-fiche" id="${esc(c.slug)}" aria-labelledby="nom-${esc(c.slug)}">
        <header class="reg-fiche__entete">
          <div>
            <h3 class="reg-fiche__nom" id="nom-${esc(c.slug)}">${esc(f.nom)}</h3>
            <p class="reg-fiche__role">${esc(f.role)}</p>
          </div>
          <span class="reg-fiche__statut${valid ? ' reg-fiche__statut--valide' : ''}">${valid ? 'Validé' : 'À valider'}</span>
        </header>
        <div class="reg-fiche__demo${c.level === 'atomes' ? '' : ' reg-fiche__demo--colonne'}">
${scopeIds(c.exemple, c.slug).trim().split('\n').map((line) => '          ' + line).join('\n')}
        </div>
        <div class="reg-fiche__colonnes">
          <section>
            <h4 class="reg-fiche__titre">Variantes</h4>
            <dl class="reg-fiche__variantes">
${f.variantes.map((v) => `              <dt>${esc(v.nom)} <code class="reg-fiche__code">${esc(v.classe)}</code></dt><dd>${esc(v.usage)}</dd>`).join('\n')}
            </dl>
            <h4 class="reg-fiche__titre">États</h4>
            <p class="reg-fiche__texte">${f.etats.map(esc).join(', ')}</p>
${f.reglage ? `            <h4 class="reg-fiche__titre">Réglage</h4>\n            <p class="reg-fiche__texte">${esc(f.reglage)}</p>` : ''}
${f.compose ? `            <h4 class="reg-fiche__titre">Composé de</h4>\n            <p class="reg-fiche__texte">${f.compose.map(esc).join(', ')}</p>` : ''}
          </section>
          <section>
            <h4 class="reg-fiche__titre">Accessibilité</h4>
            ${list(f.accessibilite)}
          </section>
          <section>
            <h4 class="reg-fiche__titre">À utiliser</h4>
            ${list(f.usage.quand)}
            <h4 class="reg-fiche__titre">À éviter</h4>
            ${list(f.usage.eviter)}
          </section>
        </div>
        <details class="reg-fiche__details">
          <summary class="reg-fiche__resume">${c.tokens.length} tokens utilisés</summary>
          <p class="reg-fiche__tokens">${c.tokens.map(esc).join(' · ')}</p>
        </details>
${valid ? '' : `        <p class="reg-fiche__commande">npm run da -- valider-composant ${esc(c.slug)}</p>`}
      </article>`;
}

export function buildRegistryHtml(components, { da }) {
  const done = components.filter((c) => c.statut === 'valide').length;
  const levels = Object.keys(LEVEL_TITLES).filter((level) => components.some((c) => c.level === level));
  const nav = components.map((c) => `<a class="reg__lien" href="#${esc(c.slug)}">${esc(c.fiche.nom)}</a>`).join('');

  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Registre des composants</title>
${da.polices ? `    <link rel="stylesheet" href="${esc(da.polices)}" />` : ''}
    <link rel="stylesheet" href="../tokens.css" />
    <link rel="stylesheet" href="../composants.css" />
    <link rel="stylesheet" href="../../apercu/registre.css" />
  </head>
  <body class="reg">
    <header class="reg__entete">
      <div>
        <h1 class="reg__titre">Registre des composants</h1>
        <p class="reg__sous">DA « ${esc(da.nom ?? da.choix)} » · ${done} sur ${components.length} composants validés</p>
      </div>
      <button class="reg__bascule" type="button" id="bascule">Passer en mode sombre</button>
    </header>
    <nav class="reg__nav" aria-label="Composants">${nav}</nav>
    <main class="reg__contenu">
${levels
  .map(
    (level) => `      <h2 class="reg__niveau">${LEVEL_TITLES[level]}</h2>
${components.filter((c) => c.level === level).map(card).join('\n')}`,
  )
  .join('\n')}
    </main>
    <script>
      const root = document.documentElement;
      const button = document.getElementById('bascule');
      let dark = matchMedia('(prefers-color-scheme: dark)').matches;
      const render = () => { button.textContent = dark ? 'Passer en mode clair' : 'Passer en mode sombre'; };
      button.addEventListener('click', () => { dark = !dark; root.dataset.theme = dark ? 'dark' : 'light'; render(); });
      render();
    </script>
  </body>
</html>
`;
}
