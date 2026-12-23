/*
  textes.js — TOUS les textes du jeu. Pour changer une blague, c’est ici, et seulement ici.

  Mode d’emploi
    - Chaque texte est entre deux accents graves : `comme ceci`. Les apostrophes et les guillemets y sont permis.
    - Une liste [ … ] = plusieurs versions, tirées au sort, jamais deux fois la même de suite. On peut en ajouter ou en
      enlever (en garder au moins une). Ne pas oublier la virgule à la fin de la ligne.
    - Une affiche s’écrit [`GROS TITRE`, `petite ligne dessous`]. Titre : 1 à 4 mots. Petite ligne : 40 signes au plus.
      La taille du titre s’adapte toute seule, sur une ou deux lignes. La petite ligne passe seule en majuscules.
    - ${…} = un nombre rempli par le jeu : à garder tel quel. <b>…</b> = en jaune, <br> = à la ligne (écrans seulement).
    - Les espaces fines avant ! ? ; : et dans « » se mettent toutes seules : taper une espace normale.

  Surprise à préserver : avant « la chute », aucune allusion aux chevilles, aux entorses, aux béquilles, aux soins
  ni au risque de glisser. Ça vaut pour les panneaux, visibles dès le menu, et pour l’écran de chargement.

  Trois endroits à part, car lus avant ce fichier :
    - l’écran de chargement et le titre LUAPOZ : index.html
    - le nom sous l’icône du téléphone : index.html (apple-mobile-web-app-title) et manifest.json
    - les inscriptions du maillot : body.js
*/
const TEXTES = {

  /* ---------- menu ---------- */
  menu: {
    regle: `Cinq tirs, trois buts, et tu passes. Même toi.`,
    commandes: `Trace ton tir vers le haut, du bout du doigt.<br><b>Un seul doigt suffit. Reste humble.</b><br>Plus c'est long, plus ça monte.<br>Plus c'est vif, plus ça cogne.<br>De biais, ça part sur le côté.<br>En courbe, ça s'enroule.`,
    jouer: `JOUER, HÉLAS`,
    record: `RECORD DU VILLAGE`,
    portrait: `Portrait officiel de Luapoz`, // lu à voix haute par les téléphones, jamais affiché
    son: `Couper ou remettre le son`, // idem
  },

  /* ---------- pendant le match ---------- */
  aide: `PARS DU BALLON ET TRACE VERS LE HAUT`,
  balleDeMatchCourt: `BALLE DE MATCH`, // en rouge, en haut à gauche
  butObligatoireCourt: `BUT OBLIGATOIRE`,

  // nom : l’affiche ; court : en haut à gauche ; en : « Sorti en… » ; sous : la petite ligne de l’affiche
  tours: [
    { nom: `PHASE DE POULES`, court: `POULES`, en: `en phase de poules`, sous: `3 buts sur 5. Les poules sont favorites` },
    { nom: `HUITIÈME DE FINALE`, court: `HUITIÈME`, en: `en huitième`, sous: `Luapoz qualifié : une enquête est ouverte` },
    { nom: `QUART DE FINALE`, court: `QUART`, en: `en quart`, sous: `La Fédération présente ses excuses` },
    { nom: `DEMI-FINALE`, court: `DEMI`, en: `en demi`, sous: `La France retient un fou rire` },
    { nom: `LA FINALE`, court: `LA FINALE`, en: `en finale`, sous: `Zidane a annulé son dîner` },
  ],
  // après la finale, sans fin
  prolongation: (n) => ({ nom: `PROLONGATION ${n}`, court: `PROLONGATION ${n}`, en: `en prolongation`, sous: `Le car est reparti. On continue` }),

  /* ---------- avant un tir décisif ---------- */
  balleDeMatch: [
    [`BALLE DE MATCH…`, `inchallah`],
    [`SILENCE !`, `Un artiste va tenter quelque chose`],
    [`À UN BUT DU BONHEUR`, `Le maire a déjà préparé un discours`],
    [`RETENEZ VOTRE SOUFFLE`, `Surtout vous, au troisième rang`],
  ],
  // le tir pour gagner la finale (celui où il marche sur le ballon)
  balleDeFinale: [
    [`LE BUT D'UNE VIE`, `Le préfet a mis sa belle cravate`],
    [`BALLE DE FINALE`, `Zidane s'est levé de son fauteuil`],
  ],
  butObligatoire: [
    [`BUT OBLIGATOIRE`, `Le communiqué de défaite est déjà prêt`],
    [`INTERDIT DE RATER`, `Arrêté municipal du 25 décembre`],
    [`DERNIÈRE CHANCE`, `Le chauffeur du car a mis le contact`],
  ],

  /* ---------- but ! (s’il y a un bonus, il remplace la petite ligne) ---------- */
  but: [
    [`BUUUUT !`, `Le gardien demande la vidéo`],
    [`BUT. SI, SI !`, `La rédaction a vérifié deux fois`],
    [`IL L'A FAIT !`, `Et volontairement, selon ses proches`],
    [`OH PUNAISE !`, `Le plus surpris, c'est lui`],
    [`ALERTE AU BUT !`, `Restez chez vous, ça peut recommencer`],
    [`C'EST DU GRAND !`, `Deux mètres, pour être précis`],
    [`PLEINE CAGE !`, `Il visait le corner, mais bravo`],
    [`C'EST DEDANS !`, `Nos experts cherchent une explication`],
    [`ZIDANE A SOURI`, `Un quart de seconde. On a les images`],
    [`IMPARABLE !`, `Sauf par quelqu'un de réveillé`],
  ],
  bonus: {
    lucarne: (n) => `LUCARNE NETTOYÉE +${n}`, // tout en haut, dans l’angle
    courbe: (n) => `BANANE +${n}`, // tir enroulé
    decisif: (n) => `SANG-FROID +${n}`, // but décisif
  },

  /* ---------- raté ---------- */
  arret: [
    [`ARRÊTÉ !`, `Par un homme en bonnet. En bonnet`],
    [`LE BARBU DIT NON`, `Pas de cadeau cette année`],
    [`RECALÉ !`, `Le ballon n'était pas sur la liste`],
    [`PASSE AU GARDIEN`, `Précise, généreuse, inutile`],
    [`CAPTÉ !`, `D'une main. L'autre tenait le journal`],
    [`COLIS LIVRÉ !`, `En main propre, contre signature`],
    [`NON.`, `Signé : le gardien`],
  ],
  poteau: [
    [`POTEAU !`, `Le seul partenaire qu'il ait trouvé`],
    [`POTEAU RENTRANT ?`, `Ah, non`],
    [`TOC, TOC !`, `Qui est là ? Pas le but`],
    [`EN PLEIN BOIS !`, `Le menuisier est en route`],
  ],
  barre: [
    [`LA BARRE !`, `Elle n'avait rien demandé`],
    [`TRANSVERSALE !`, `Un mot bien long pour dire raté`],
    [`BOÏÏÏNG !`, `Saint-Frusquin croit qu'il est midi`],
    [`ÇA COGNE EN HAUT !`, `L'histoire de sa vie, à deux mètres`],
  ],
  dessus: [
    [`TROP HAUT !`, `Même pour lui`],
    [`PAR-DESSUS !`, `Un renne a été touché. Il va bien`],
    [`EN ORBITE !`, `Retour du ballon prévu à Pâques`],
    [`DANS LES NUAGES !`, `La tour de contrôle demande qui c'est`],
  ],
  aCote: [
    [`À CÔTÉ !`, `Le but n'a pourtant pas bougé`],
    [`DEHORS !`, `Un pigeon a porté plainte`],
    [`PRESQUE !`, `Presque quoi, on ne sait pas`],
    [`C'EST LE PARKING !`, `La voiture beige, elle est à vous ?`],
  ],

  /* ---------- écran : tour gagné ---------- */
  gagne: [
    { titre: `ÇA PASSE !`, texte: `Personne ne comprend, et surtout pas Luapoz.` },
    { titre: `QUALIFIÉ !`, texte: `À Saint-Frusquin, le maire a ouvert le mousseux et fermé l'école.` },
    { titre: `IL A OSÉ`, texte: `La Fédération parle d'un « incident technique » et promet que ça ne se reproduira pas.` },
  ],
  resultat: (pour, contre, score) => `Victoire <b>${pour} à ${contre}</b> · Score <b>${score}</b>`,
  sansFaute: (n) => `Sans-faute <b>+${n}</b>. L'antidopage arrive.`,
  avantFinale: `Et maintenant, <b>LA FINALE</b>. Prévenez la famille.`,
  suivant: `TOUR SUIVANT`,
  versFinale: `EN FINALE !`,

  /* ---------- écran : éliminé ---------- */
  perdu: [
    { titre: `ÉLIMINÉ`, texte: `Ça aurait pu. Mais non. Nos experts pointent un léger manque de football.` },
    { titre: `COMMUNIQUÉ`, texte: `La Fédération ne connaît aucun Luapoz, n'en a jamais connu et souhaite bon courage à sa famille.` },
    { titre: `RETOUR EN CAR`, texte: `Luapoz voyage assis. Ses jambes voyagent en soute.` },
    { titre: `FLASH SPÉCIAL`, texte: `Saint-Frusquin : une cellule psychologique est ouverte. Pour le ballon.` },
    { titre: `L'AVIS DE L'EXPERT`, texte: `« C'est un grand joueur. Deux mètres. Pour le reste, je n'ai pas de données. »` },
    { titre: `RESTONS DIGNES`, texte: `Zidane a tout vu. Il a eu l'immense élégance de ne rien dire.` },
    { titre: `BONNE NOUVELLE`, texte: `La coiffure est intacte. C'est tout le reste qui inquiète.` },
  ],
  bilan: (en, buts, score, record) => `Sorti <b>${en}</b><br>Buts <b>${buts}</b> · Score <b>${score}</b><br>Record du village <b>${record}</b>`,
  rejouer: `REJOUER QUAND MÊME`,

  /* ---------- la chute ---------- */
  chute: {
    ballon: [`TIENS, UN BALLON…`, ``], // il pose le pied dessus
    cheville: [`CROUIC !`, `Ceci était une cheville`], // elle se détend comme un ressort
    cri: [`AAAAAÏE !`, `Entendu jusqu'à Saint-Frusquin`],
    secours: [`LES SECOURS !`, `Diplôme en cours de validation`], // les deux brancardiers arrivent
    mauvaisPied: [`PAS CELUI-LÀ !`, `Il en avait pourtant un autre`], // ils attrapent la cheville blessée
  },

  /* ---------- écran de fin, après le cadeau ---------- */
  fin: {
    titre: `ENTORSE NATIONALE`,
    texte: (buts, score) => `<b>Communiqué médical n° 10</b><br>Ça aurait pu, mais non, car tu es un sous-doué du foot qui se fait des entorses en glissant sur les balles.<br><br>Ballon : il va bien.<br>Cheville : format pastèque.<br>Talent : état stable, hélas.<br>Traitement : glace, repos, vin chaud.<br><br>Buts <b>${buts}</b> · Score <b>${score}</b><br><b>Joyeux Noël, Luapoz !</b>`,
    rejouer: `REJOUER EN BOITANT`,
  },

  /* ---------- panneaux publicitaires : du grand n’importe quoi, 34 signes au plus.
     Le premier est toujours affiché ; sept autres sont tirés au sort à chaque chargement (en garder au moins huit). ---------- */
  panneaux: [
    `LE PHASME EST LA NOUVELLE NOISETTE`,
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
