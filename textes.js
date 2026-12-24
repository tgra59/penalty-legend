/*
  textes.js — TOUS les textes du jeu. Pour changer une blague, c’est ici, et seulement ici.

  Mode d’emploi
    - Chaque texte est entre deux accents graves : `comme ceci`. Les apostrophes et les guillemets y sont permis.
    - Une liste [ … ] = plusieurs versions, tirées au sort, jamais deux fois la même de suite. On peut en ajouter ou en
      enlever (en garder au moins une). Ne pas oublier la virgule à la fin de la ligne.
    - Une affiche s’écrit [`GROS TITRE`, `petite ligne dessous`]. Titre : 1 à 4 mots. Petite ligne : 25 signes, pas plus. Le plus court gagne.
      La taille du titre s’adapte toute seule, sur une ou deux lignes. La petite ligne passe seule en majuscules.
    - ${…} = un nombre rempli par le jeu : à garder tel quel. <b>…</b> = en jaune, <br> = à la ligne (écrans seulement).
    - Les espaces fines avant ! ? ; : et dans « » se mettent toutes seules : taper une espace normale.

  Surprise à préserver : avant « la chute », aucune allusion aux chevilles, aux entorses, aux béquilles, aux soins
  ni au risque de glisser. Ça vaut pour les panneaux, visibles dès le menu, et pour l’écran de chargement.

  Le gardien s’appelle El Macwon. Le ton : la satire politique (49.3, taxes, pouvoir d’achat, dette…).
  Les blagues sur l’hôpital attendent la chute, à cause de la surprise ci-dessus.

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
    regle: `5 tirs. 3 buts. Tu passes.`,
    commandes: `Trace ton tir du bout du doigt.<br>Long : haut. Vif : fort. Courbé : enroulé.`,
    jouer: `JOUER, HÉLAS`,
    record: `RECORD`,
    portrait: `Portrait officiel de Luapoz`, // lu à voix haute par les téléphones, jamais affiché
    son: `Couper ou remettre le son`, // idem
  },

  /* ---------- pendant le match ---------- */
  aide: `TRACE VERS LE HAUT`,
  balleDeMatchCourt: `BALLE DE MATCH`, // en rouge, en haut à gauche
  butObligatoireCourt: `BUT OBLIGATOIRE`,

  // nom : l’affiche ; court : en haut à gauche ; en : « Sorti en… » ; sous : la petite ligne de l’affiche
  tours: [
    { nom: `PHASE DE POULES`, court: `POULES`, en: `en phase de poules`, sous: `3 buts sur 5` },
    { nom: `HUITIÈME DE FINALE`, court: `HUITIÈME`, en: `en huitième`, sous: `Une enquête est ouverte` },
    { nom: `QUART DE FINALE`, court: `QUART`, en: `en quart`, sous: `Un Grenelle est convoqué` },
    { nom: `DEMI-FINALE`, court: `DEMI`, en: `en demi`, sous: `La France pouffe` },
    { nom: `LA FINALE`, court: `LA FINALE`, en: `en finale`, sous: `Zidane a annulé son dîner` },
  ],
  // après la finale, sans fin
  prolongation: (n) => ({ nom: `PROLONGATION ${n}`, court: `PROLONGATION ${n}`, en: `en prolongation`, sous: `Le car est reparti` }),

  /* ---------- avant un tir décisif ---------- */
  balleDeMatch: [
    [`BALLE DE MATCH…`, `inchallah`],
    [`SILENCE !`, `L'Élysée consulte`],
    [`À UN BUT DU BONHEUR`, `Le maire relit son discours`],
    [`RETENEZ VOTRE SOUFFLE`, `Il sera bientôt taxé`],
  ],
  // le tir pour gagner la finale (celui où il marche sur le ballon)
  balleDeFinale: [
    [`LE BUT D'UNE VIE`, `Le préfet est ému`],
    [`BALLE DE FINALE`, `Zidane s'est levé`],
  ],
  butObligatoire: [
    [`BUT OBLIGATOIRE`, `Décret publié cette nuit`],
    [`INTERDIT DE RATER`, `Sinon, c'est 135 €`],
    [`DERNIÈRE CHANCE`, `Avant la dissolution`],
  ],

  /* ---------- but ! (s’il y a un bonus, il remplace la petite ligne) ---------- */
  but: [
    [`BUUUUT !`, `Ça passe crème, comme un 49.3`],
    [`QUEL BOULET !`, `Une vraie balle de flashball`],
    [`ADOPTÉ !`, `Sans vote, évidemment`],
    [`EL MACWON CENSURÉ`, `Enfin une motion qui passe`],
    [`GARDIEN, DÉMISSION !`, `Il nomme un autre gardien`],
    [`ÇA FILE AU FOND !`, `Comme le pouvoir d'achat`],
    [`ÇA GRIMPE !`, `Comme le prix du plein`],
    [`ENCORE UN 49.3 !`, `On ne les compte plus`],
    [`TROU DANS LE BUDGET`, `Et dans la défense`],
    [`IL L'A FAIT !`, `Sans cabinet de conseil`],
    [`ZIDANE A SOURI`, `On a les images`],
  ],
  bonus: {
    lucarne: (n) => `LUCARNE NETTOYÉE +${n}`, // tout en haut, dans l’angle
    courbe: (n) => `BANANE +${n}`, // tir enroulé
    decisif: (n) => `SANG-FROID +${n}`, // but décisif
  },

  /* ---------- raté ---------- */
  arret: [
    [`ARRÊTÉ !`, `Par 49.3`],
    [`EL MACWON DIT NON`, `Et en même temps, oui`],
    [`CAPTÉ !`, `Comme votre salaire`],
    [`MOTION REJETÉE !`, `Il reste en place`],
    [`TAXÉ !`, `Le ballon aussi`],
    [`TRAVERSE LA RUE`, `Tu trouveras un but`],
    [`PRÉLEVÉ À LA SOURCE`, `Merci de votre effort`],
    [`NON.`, `Le débat est clos`],
  ],
  poteau: [
    [`POTEAU !`, `Nommé ministre dans l'heure`],
    [`POTEAU RENTRANT ?`, `Ah, non`],
    [`TOC, TOC !`, `Guichet fermé, voir le site`],
  ],
  barre: [
    [`LA BARRE !`, `Elle recule, comme la retraite`],
    [`TRANSVERSALE !`, `En français : raté`],
    [`BOÏÏÏNG !`, `Saint-Frusquin croit qu'il est midi`],
    [`ÇA COGNE EN HAUT !`, `En bas, ça paie`],
  ],
  dessus: [
    [`TROP HAUT !`, `Comme la facture de gaz`],
    [`PAR-DESSUS !`, `Un renne touché. Il va bien`],
    [`EN ORBITE !`, `Il y croise la dette`],
    [`DANS LES NUAGES !`, `Le gouvernement salue`],
  ],
  aCote: [
    [`À CÔTÉ !`, `Comme une promesse`],
    [`DEHORS !`, `Dissolution du ballon`],
    [`PRESQUE !`, `Ouvrons un grand débat`],
    [`C'EST LE PARKING !`, `Payant, évidemment`],
  ],

  /* ---------- El Macwon vous provoque (après un tir raté). Une liste par geste ---------- */
  provocations: {
    doigt: [[`IL VOUS A ENTENDUS`, `Voici sa réponse`], [`DIALOGUE SOCIAL`, `Première proposition`], [`CONSULTATION CITOYENNE`, `Résultat : un doigt`]],
    flashball: [[`MAINTIEN DE L'ORDRE`, `Tout s'est bien passé`], [`SOMMATION D'USAGE`, `Après le tir`], [`PAN !`, `Aucune bavure, dit-il`]],
    poches: [[`LES CAISSES SONT VIDES`, `Il a bien cherché`], [`PLUS UN ROND !`, `Demandez aux actionnaires`], [`ET VOTRE AUGMENTATION ?`, `Voilà, voilà`]],
    billet: [[`500 € EN FUMÉE`, `C'étaient les vôtres`], [`BUDGET ADOPTÉ`, `Bien au chaud`], [`IL FAIT DES ÉCONOMIES`, `De chauffage`]],
  },

  /* ---------- écran : tour gagné ---------- */
  gagne: [
    { titre: `ÇA PASSE !`, texte: `En force, comme d'habitude.` },
    { titre: `QUALIFIÉ !`, texte: `Pour fêter ça, on ferme une école.` },
    { titre: `IL A OSÉ`, texte: `El Macwon évoque un manque de pédagogie.` },
  ],
  resultat: (pour, contre, score) => `Victoire <b>${pour} à ${contre}</b> · Score <b>${score}</b>`,
  sansFaute: (n) => `Sans-faute <b>+${n}</b>`,
  avantFinale: `Et maintenant, <b>LA FINALE</b>.`,
  suivant: `TOUR SUIVANT`,
  versFinale: `EN FINALE !`,

  /* ---------- écran : éliminé ---------- */
  perdu: [
    { titre: `ÉLIMINÉ`, texte: `Il coûtait un pognon de dingue.` },
    { titre: `COMMUNIQUÉ`, texte: `El Macwon vous a entendus. Il ne change rien.` },
    { titre: `RETOUR EN CAR`, texte: `Le train a été supprimé.` },
    { titre: `FLASH SPÉCIAL`, texte: `Un numéro vert est ouvert. Il sonne occupé.` },
    { titre: `L'AVIS DE L'EXPERT`, texte: `« Il est grand. » Rapport facturé au contribuable.` },
    { titre: `RESTONS DIGNES`, texte: `Zidane a tout vu. Il n'a rien dit.` },
    { titre: `BONNE NOUVELLE`, texte: `La défaite n'est pas imposable. Pas encore.` },
  ],
  bilan: (en, buts, score, record) => `Sorti <b>${en}</b><br>Buts <b>${buts}</b> · Score <b>${score}</b><br>Record <b>${record}</b>`,
  rejouer: `REJOUER`,

  /* ---------- la chute ---------- */
  chute: {
    ballon: [`TIENS, UN BALLON…`, ``], // il pose le pied dessus
    cheville: [`CROUIC !`, `C'était une cheville`], // elle se détend comme un ressort
    cri: [`AAAAAÏE !`, `Entendu à Saint-Frusquin`],
    secours: [`LES SECOURS !`, `Les urgences sont fermées`], // les deux brancardiers arrivent
    mauvaisPied: [`PAS CELUI-LÀ !`, ``], // ils attrapent la cheville blessée
  },

  /* ---------- écran de fin, après le cadeau ---------- */
  fin: {
    titre: `ENTORSE NATIONALE`,
    texte: (buts, score) => `Ça aurait pu, mais non, car tu es un sous-doué du foot qui se fait des entorses en glissant sur les balles.<br><br>Cheville : pastèque.<br>Prochain rendez-vous : dans huit mois.<br>Talent : stable, hélas.<br><br>Buts <b>${buts}</b> · Score <b>${score}</b>`,
    rejouer: `REJOUER EN BOITANT`,
  },

  /* ---------- panneaux publicitaires : du grand n’importe quoi, 34 signes au plus.
     Le premier est toujours affiché ; sept autres sont tirés au sort à chaque chargement (en garder au moins huit). ---------- */
  panneaux: [
    `EL MACWON : C'EST SON PROJEEEET`,
    `LE PHASME EST LA NOUVELLE NOISETTE`,
    `LE 49.3 SE DÉGUSTE FROID`,
    `ICI, BIENTÔT, UNE TAXE`,
    `LE RUISSELLEMENT EST EN PANNE`,
    `DETTE À VENDRE, ÉTAT NEUF`,
    `RETRAITE À 64 ANS, OU À 92`,
    `LE PLEIN EN 36 MENSUALITÉS`,
    `CASSEROLES INTERDITES AU STADE`,
    `UNE COMMISSION SUR LES COMMISSIONS`,
    `DISSOLUTION : -50 % CE WEEK-END`,
    `ON VOUS A COMPRIS. SUIVANT !`,
    `LES GROS LOLOS À MARCEL`,
    `JOYEUX NOËL, SAUF À GÉRARD`,
    `LA BISCOTTE VOUS REGARDE`,
    `LE MARDI EST ANNULÉ`,
    `MANGEZ DES ESCALIERS`,
    `TON PÈRE EST UN TABOURET`,
    `ADOPTEZ UN RADIATEUR`,
    `RENDS-MOI MON SLIP, GÉRARD`,
    `LE FROMAGE SAIT TOUT`,
    `MOULES À VOLONTÉ, SANS LES MOULES`,
    `L'EAU, MAIS EN POUDRE`,
    `DIVORCEZ D'UN POIREAU`,
    `-30 % SUR LES BEAUX-FRÈRES`,
    `CECI EST UNE COURGETTE`,
    `BIENTÔT ICI, UN AUTRE PANNEAU`,
    `LA RACLETTE EST UN SPORT`,
    `NON AU PAPIER PEINT LIQUIDE`,
    `JEAN-MICHEL, RAPPELLE TA MÈRE`,
    `LE HOMARD N'A PAS SOUHAITÉ RÉAGIR`,
    `VOTEZ POUR LA MOQUETTE`,
    `UN SLIP, DEUX ITINÉRAIRES`,
    `POULET DISPONIBLE EN MAUVE`,
    `LE GRUYÈRE EST UNE RUMEUR`,
  ],
}

/* ======================================================================
   Mécanique : rien à modifier en dessous
   ====================================================================== */
const FINE = '\u202f', DURE = '\u00a0'
const typo = (s) => s.replace(/'/g, '’').replace(/ ([!?;»])/g, `${FINE}$1`).replace(/« /g, `«${FINE}`).replace(/ :/g, `${DURE}:`).replace(/ (\+?\d)/g, `${DURE}$1`).replace(/(\d) à /g, `$1${DURE}à${DURE}`).replace(/ ·/g, `${DURE}·`)
const propre = (v) => typeof v === 'string' ? typo(v) : typeof v === 'function' ? (...a) => propre(v(...a)) : Array.isArray(v) ? v.map(propre) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, propre(x)]))

export const TXT = propre(TEXTES)

/** one entry of a list at random, never the same twice in a row */
const lastPick = new WeakMap()
export function pick (list) {
  const old = lastPick.get(list)
  let i = Math.floor(Math.random() * (old === undefined ? list.length : list.length - 1))
  if (i >= old && list.length > 1) i++
  lastPick.set(list, i)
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

/** small banner line: one line if it fits, otherwise two of about the same length */
export function fitSub (el, text) {
  setLines(el, [text])
  if (el.offsetWidth <= window.innerWidth * 0.86) return
  let best = Infinity, lines = [text]
  for (const two of halves(text)) {
    setLines(el, two)
    if (el.offsetWidth > window.innerWidth * 0.86) continue
    const cost = el.offsetWidth * (/[.,:?!…·]$/.test(two[0]) ? 0.75 : / (le|la|les|de|du|des|un|une|à|a|au|en|et|ça|se|ne|on)$/i.test(two[0]) ? 1.15 : 1) // best after a full stop or a comma, not after « les »
    if (cost < best) { best = cost; lines = two }
  }
  setLines(el, lines)
}
