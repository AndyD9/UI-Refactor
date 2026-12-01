// Génère la page de comparaison des directions artistiques (dist/apercu/index.html).

const esc = (text) =>
  String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const SCAN_ICON =
  '<svg class="bouton__icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9v6M12 9v6M16 9v6"/></svg>';

const MACROS = [
  { nom: 'Protéines', valeur: '64 g', cible: '110 g', niveau: 58 },
  { nom: 'Glucides', valeur: '148 g', cible: '250 g', niveau: 59 },
  { nom: 'Lipides', valeur: '41 g', cible: '70 g', niveau: 59 },
];

const REPAS = [
  { nom: 'Yaourt grec, miel', detail: 'Petit-déjeuner', kcal: '180', scanne: true },
  { nom: 'Salade de lentilles', detail: 'Déjeuner', kcal: '420', scanne: true },
  { nom: 'Pomme', detail: 'Collation', kcal: '80', scanne: false },
];

function screen(slug) {
  return `
      <div class="ecran">
        <div>
          <h3 class="ecran__titre">Aujourd'hui</h3>
          <p class="ecran__date">Jeudi 26 novembre</p>
        </div>

        <div class="carte">
          <div class="resume">
            <div class="anneau" role="img" aria-label="1 240 kilocalories sur 2 000, soit 62 % de l'objectif">
              <div class="anneau__centre">
                <span class="chiffre anneau__valeur">1 240</span>
                <span class="anneau__unite">kcal</span>
              </div>
            </div>
            <p class="resume__texte">
              <span class="chiffre resume__reste">760 kcal</span>
              restantes sur 2 000
            </p>
          </div>
          <ul class="macros">
${MACROS.map(
  (m) => `            <li>
              <div class="macro__ligne"><span>${m.nom}</span><span class="chiffre">${m.valeur} / ${m.cible}</span></div>
              <div class="macro__jauge"><div class="macro__niveau" style="inline-size: ${m.niveau}%"></div></div>
            </li>`,
).join('\n')}
          </ul>
        </div>

        <div class="carte">
          <ul class="repas">
${REPAS.map(
  (r) => `            <li class="repas__ligne">
              <div>
                <p class="repas__nom">${r.nom}</p>
                <p class="repas__detail">${r.detail}${r.scanne ? ' <span class="pastille">Scanné</span>' : ''}</p>
              </div>
              <span class="chiffre">${r.kcal} kcal</span>
            </li>`,
).join('\n')}
          </ul>
        </div>

        <div class="champ">
          <label class="champ__libelle" for="recherche-${slug}">Rechercher un aliment</label>
          <input class="champ__saisie" id="recherche-${slug}" type="search" placeholder="Pain complet, banane…" />
        </div>

        <div class="actions">
          <button class="bouton" type="button">${SCAN_ICON}Scanner un aliment</button>
          <button class="bouton bouton--secondaire" type="button">Ajouter à la main</button>
        </div>
      </div>`;
}

const list = (items) => `<ul class="direction__liste">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;

export function buildPreviewHtml(directions, { brief }) {
  const sections = directions
    .map(
      (d, i) => `
    <section class="direction" data-da="${esc(d.slug)}" aria-labelledby="nom-${esc(d.slug)}">
      <header>
        <p class="direction__numero">Direction ${i + 1}</p>
        <h2 class="direction__nom" id="nom-${esc(d.slug)}">${esc(d.nom)}</h2>
        <p class="direction__intention">${esc(d.intention)}</p>
      </header>
${screen(esc(d.slug))}
      <div>
        <h3 class="direction__sous-titre">Principes</h3>
        ${list(d.principes)}
        <h3 class="direction__sous-titre">À éviter</h3>
        ${list(d.interdits)}
        <h3 class="direction__sous-titre">Pour la valider</h3>
        <p class="direction__commande">npm run da -- valider-da ${esc(d.slug)}</p>
      </div>
    </section>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Propositions de DA</title>
${directions.filter((d) => d.polices).map((d) => `    <link rel="stylesheet" href="${esc(d.polices)}" />`).join('\n')}
    <link rel="stylesheet" href="../tokens.css" />
    <link rel="stylesheet" href="directions.css" />
    <link rel="stylesheet" href="../../apercu/apercu.css" />
  </head>
  <body class="apercu">
    <header class="apercu__entete">
      <div>
        <h1 class="apercu__titre">${directions.length} directions artistiques à comparer</h1>
        <p class="apercu__brief">${esc(brief)}</p>
      </div>
      <button class="apercu__bascule" type="button" id="bascule">Passer en mode sombre</button>
    </header>
    <main class="directions">
${sections}
    </main>
    <script>
      const root = document.documentElement;
      const button = document.getElementById('bascule');
      const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
      let dark = systemDark;
      const render = () => { button.textContent = dark ? 'Passer en mode clair' : 'Passer en mode sombre'; };
      button.addEventListener('click', () => { dark = !dark; root.dataset.theme = dark ? 'dark' : 'light'; render(); });
      render();
    </script>
  </body>
</html>
`;
}
