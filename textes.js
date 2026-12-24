/*
  textes.js — TOUS les textes du jeu. Pour changer une blague, c’est ici, et seulement ici.

  L’esprit
    - Après chaque tir, une grande annonce : une seule ligne, drôle toute seule. Jamais de petite ligne dessous.
    - En plus, de temps en temps, une bulle : Luapoz (il tutoie) ou El Macwon (il vouvoie), une fois l’annonce lue.
      Une seule bulle (ou un échange) et une seule provocation du gardien par tour, jamais sur deux tirs de suite,
      et rien de tout ça au premier tir. Réglages : « rhythm » dans game.js.
    - Comme elles sont rares, les bulles doivent toutes être bonnes : pas de réplique de remplissage.

  Mode d’emploi
    - Chaque texte est entre deux accents graves : `comme ceci`. Les apostrophes et les guillemets y sont permis.
    - Une liste [ … ] = plusieurs versions, tirées au sort ; toutes passent avant qu’une revienne. On peut en ajouter ou en
      enlever, et même vider une liste de bulles ; garder au moins un titre partout. Garder la virgule à la fin de la ligne.
    - Une annonce : 1 à 4 mots. La taille s’adapte toute seule, sur une ou deux lignes. Le plus court gagne.
    - Un échange s’écrit [`Luapoz dit`, `El Macwon répond`]. Une bulle : 40 signes au plus.
      Elle reste affichée le temps de la lire (réglage : tempsDeLecture dans bulles.js).
    - ${…} = un nombre rempli par le jeu : à garder tel quel. <b>…</b> = en jaune, <br> = à la ligne (écrans seulement).
    - Les espaces fines avant ! ? ; : et dans « » se mettent toutes seules : taper une espace normale.

  Surprise à préserver : avant « la chute », aucune allusion aux chevilles, aux entorses, aux béquilles, aux soins
  ni au risque de glisser. Ça vaut pour les panneaux, visibles dès le menu, et pour l’écran de chargement.

  Quelques endroits à part, car lus avant ce fichier :
    - l’écran de chargement et le titre (LUAPOZ… VS EL MACWON) : index.html
    - le nom sous l’icône du téléphone : index.html (apple-mobile-web-app-title) et manifest.json
    - le guide d’installation iPhone : index.html
    - les inscriptions du maillot : body.js
    - la scène du cadeau : tout en haut de gift.js
    - le billet de 500 : taunt-billet.js
*/
const TEXTES = {

  /* ---------- menu ---------- */
  menu: {
    regle: `5 tirs. 3 buts. Tu passes.<br>Vise les coins, le milieu est gardé.`,
    commandes: `Trace ton tir du bout du doigt.<br>Long : haut. Vif : fort. Courbé : enroulé.`,
    jouer: `JOUER, HÉLAS`,
    record: `RECORD`,
    portrait: `Portrait officiel de Luapoz`, // lu à voix haute par les téléphones, jamais affiché
    son: `Couper ou remettre le son`, // idem
  },

  /* ---------- pendant le match ---------- */
  aide: `TRACE VERS LE HAUT`,

  // nom : l’affiche ; court : en haut à gauche ; en : « Sorti en… »
  tours: [
    { nom: `PHASE DE POULES`, court: `POULES`, en: `en phase de poules` },
    { nom: `HUITIÈME DE FINALE`, court: `HUITIÈME`, en: `en huitième` },
    { nom: `QUART DE FINALE`, court: `QUART`, en: `en quart` },
    { nom: `DEMI-FINALE`, court: `DEMI`, en: `en demi` },
    { nom: `LA FINALE`, court: `LA FINALE`, en: `en finale` },
  ],
  // après la finale, sans fin
  prolongation: (n) => ({ nom: `PROLONGATION ${n}`, court: `PROLONGATION ${n}`, en: `en prolongation` }),

  /* ---------- avant un tir décisif : Court = en rouge en haut à gauche ; les listes = en grand ---------- */
  balleDeMatchCourt: `BALLE DE MATCH`,
  butObligatoireCourt: `BUT OBLIGATOIRE`,
  balleDeMatch: [`BALLE DE MATCH !`, `SILENCE !`, `RETENEZ VOTRE SOUFFLE !`],
  butObligatoire: [`BUT OBLIGATOIRE !`, `INTERDIT DE RATER !`, `DERNIÈRE CHANCE !`],
  balleDeFinale: `Zidane me regarde.`, // bulle de Luapoz, avant le tir pour gagner la finale

  /* ---------- après un tir ---------- */
  tirs: {
    but: {
      titres: [`BUUUUUT !`, `GOLAZO !`, `EL MACWON CENSURÉ !`, `ADOPTÉ SANS VOTE !`, `GARDIEN, DÉMISSION !`, `TROU DANS LE BUDGET !`, `ZIDANE A SOURI !`, `ÇA, ÇA RUISSELLE !`, `IL L'A FAIT !`],
      lucarne: [`PLEINE LUCARNE !`, `LUCARNE NETTOYÉE !`], // tout en haut, dans l’angle
      courbe: [`QUELLE BANANE !`, `ENROULÉ, C'EST PESÉ !`], // tir enroulé
      patate: [`MISSILE !`, `QUELLE PATATE !`], // balle très rapide
      decisif: [`BUT DE LÉGENDE !`, `LE PEUPLE EXULTE !`, `BUUUUUUUUT !`],
      luapoz: [],
      macwon: [],
      echanges: [
        [`C'est passé crème.`, `Comme un 49.3.`],
        [`T'as plongé où, là ?`, `Et à droite, et à gauche.`],
        [`T'étais où ?`, `Au Touquet.`],
      ],
    },
    arret: {
      titres: [`ARRÊTÉ !`, `MOTION REJETÉE !`, `TAXÉ !`, `CONFISQUÉ !`, `REFUSÉ PAR DÉCRET !`, `LE DÉBAT EST CLOS !`, `NON, C'EST NON !`],
      luapoz: [],
      macwon: [`Prélevé à la source.`],
      echanges: [[`Je voulais juste un but…`, `Traversez la rue.`]],
    },
    poteau: { titres: [`POTEAU !`, `TOC, TOC, TOC !`, `POTEAU MACWONISTE !`], luapoz: [], macwon: [], echanges: [[`Poteau !`, `Oui, un ami à moi.`]] },
    barre: { titres: [`LA BARRE !`, `BOÏÏÏNG !`], luapoz: [], macwon: [], echanges: [] },
    dessus: { titres: [`TROP HAUT !`, `EN ORBITE !`, `PLUS HAUT QUE LA DETTE !`], luapoz: [`Il va redescendre ?`], macwon: [], echanges: [] },
    aCote: { titres: [`À CÔTÉ !`, `SUR LE PARKING !`, `PARTI EN RTT !`, `HORS SUJET !`], luapoz: [], macwon: [`Je n'ai même pas bougé.`, `Et ça touche le RSA…`], echanges: [[`Le terrain penche !`, `À droite, oui.`]] },
  },
  // quand la balle part très vite, à la place des autres bulles : El Macwon, après avoir encaissé le but, ou après l’avoir arrêtée
  patate: {
    but: [`Putain, un vrai flashball, celle-là !`, `Bordel, sacrée patate…`],
    arret: [`Bordel, sacrée patate…`],
  },
  // sous le score, en haut à droite
  bonus: { lucarne: `LUCARNE +50`, courbe: `ENROULÉ +25`, decisif: `SANG-FROID +50` },

  /* ---------- les provocations d’El Macwon, après certains tirs ratés : le geste suffit. Des bulles sont possibles pour chaque geste ---------- */
  provocations: {
    billet: [`C'était le vôtre.`, `On va lui sucrer son RSA, à lui.`], // quand le billet brûle
  },

  /* ---------- écran : tour gagné (la phrase d’El Macwon : une fois sur deux) ---------- */
  gagne: { titre: `QUALIFIÉ !`, phrases: [`El Macwon : « Ce n'est pas une défaite. C'est une réforme. »`] },
  resultat: (pour, contre, score) => `Victoire <b>${pour} à ${contre}</b> · Score <b>${score}</b>`,
  sansFaute: (n) => `Sans-faute <b>+${n}</b>`,
  suivant: `TOUR SUIVANT`,
  versFinale: `EN FINALE !`,

  /* ---------- écran : éliminé (idem) ---------- */
  perdu: { titre: `ÉLIMINÉ`, phrases: [`El Macwon : « Il n'y a pas de but magique. »`, `Luapoz : « On rentre comment ? »`] },
  bilan: (en, buts, score, record) => `Sorti <b>${en}</b><br>Buts <b>${buts}</b> · Score <b>${score}</b><br>Record <b>${record}</b>`,
  rejouer: `REJOUER`,

  /* ---------- la chute ---------- */
  chute: {
    ballon: `Tiens, un ballon.`, // bulle : il pose le pied dessus
    cheville: `CROUIC !`, // titre : elle se détend comme un ressort
    cri: `AAAAAÏE !`, // titre
    pasMoi: `C'est pas moi.`, // bulle d’El Macwon, tout bas
    mauvaisPied: `Pas celui-là !`, // bulle : les brancardiers attrapent la cheville blessée
  },

  /* ---------- écran de fin, après le cadeau ---------- */
  fin: {
    titre: `ENTORSE NATIONALE`,
    texte: (buts, score) => `Ça aurait pu, mais non, car tu es un sous-doué du foot qui se fait des entorses en glissant sur les balles.<br><br>Buts <b>${buts}</b> · Score <b>${score}</b>`,
    rejouer: `REJOUER EN BOITANT`,
  },

  /* ---------- panneaux publicitaires : 34 signes au plus.
     Le premier est toujours affiché ; sept autres sont tirés au sort à chaque chargement (en garder au moins huit). ---------- */
  panneaux: [
    `EL MACWON : C'EST SON PROJEEEET`,
    `ICI, BIENTÔT, UNE TAXE`,
    `DETTE À VENDRE, ÉTAT NEUF`,
    `LE RUISSELLEMENT EST EN PANNE`,
    `CASSEROLES INTERDITES AU STADE`,
    `LA BISCOTTE VOUS REGARDE`,
    `LE MARDI EST ANNULÉ`,
    `RENDS-MOI MON SLIP, GÉRARD`,
    `MOULES À VOLONTÉ, SANS LES MOULES`,
    `CECI EST UNE COURGETTE`,
    `LE HOMARD N'A PAS SOUHAITÉ RÉAGIR`,
    `JEAN-MICHEL, RAPPELLE TA MÈRE`,
  ],
}

/* ======================================================================
   Mécanique : rien à modifier en dessous
   ====================================================================== */
const FINE = '\u202f', DURE = '\u00a0'
const typo = (s) => s.replace(/'/g, '’').replace(/ ([!?;»])/g, `${FINE}$1`).replace(/« /g, `«${FINE}`).replace(/ :/g, `${DURE}:`).replace(/ (\+?\d)/g, `${DURE}$1`).replace(/(\d) à /g, `$1${DURE}à${DURE}`).replace(/ ·/g, `${DURE}·`)
const propre = (v) => typeof v === 'string' ? typo(v) : typeof v === 'function' ? (...a) => propre(v(...a)) : Array.isArray(v) ? v.map(propre) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, propre(x)]))

export const TXT = propre(TEXTES)

/** one entry of a list at random; all of them come up before one comes back, and never the same twice in a row */
const bags = new WeakMap()
export function pick (list) {
  let bag = bags.get(list)
  if (!bag) bags.set(list, bag = { left: [], last: -1 })
  if (!bag.left.length) bag.left = list.map((_, i) => i)
  const can = bag.left.filter((i) => i !== bag.last), i = (can.length ? can : bag.left)[Math.floor(Math.random() * (can.length || bag.left.length))]
  bag.left.splice(bag.left.indexOf(i), 1); bag.last = i
  return list[i]
}

/** fills every element of the page that carries data-txt / data-alt / data-aria="path.in.TXT" */
export function fillPage () {
  const get = (path) => path.split('.').reduce((o, k) => o[k], TXT)
  for (const e of document.querySelectorAll('[data-txt]')) e.innerHTML = get(e.dataset.txt)
  for (const e of document.querySelectorAll('[data-alt]')) e.alt = get(e.dataset.alt)
  for (const e of document.querySelectorAll('[data-aria]')) e.setAttribute('aria-label', get(e.dataset.aria))
}

/* writes the text as one or two unbreakable lines */
const setLines = (el, lines) => el.replaceChildren(...lines.map((l) => { const s = document.createElement('span'); s.textContent = l; return s }))
const halves = (text) => { const w = text.split(' '); return w.slice(1).map((_, i) => [w.slice(0, i + 1).join(' '), w.slice(i + 1).join(' ')]) }

/** big banner text: as large as the style sheet allows, on one line or two, whichever reads larger */
export function fitText (el, text) {
  el.style.fontSize = ''
  const css = getComputedStyle(el), max = parseFloat(css.fontSize), room = window.innerWidth * (parseFloat(css.getPropertyValue('--room')) || 0.86)
  const size = (lines, cap) => { setLines(el, lines); return Math.min(cap, max * room / el.offsetWidth) }
  let lines = [text], best = size(lines, max)
  for (const two of halves(text)) {
    const s = size(two, max * 0.78)
    if (s > best * (lines.length > 1 ? 1 : 1.15)) { best = s; lines = two }
  }
  setLines(el, lines); el.style.fontSize = `${best}px`
}
