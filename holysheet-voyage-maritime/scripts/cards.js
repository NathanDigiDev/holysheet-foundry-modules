/**
 * HolySheet Voyage maritime — Paquets Événements et Dangers des mers.
 *
 * Une carte n'affiche que son illustration et son nom : le MJ garde le lexique
 * (effets à jouer en RP) hors module. `fx` = ce que le module fait tout seul :
 *  - "bonus" : le même joueur relance 1D6 (Vent dans le dos) ;
 *  - "wind"  : le vent tourne + relance imposée de `dice` D6 dans sa direction ;
 *  - "storm" : tempête pendant un tour complet, le vent tourne entre chaque joueur.
 * `n` = nombre d'exemplaires dans le paquet.
 * `gm` = description de la carte, montrée au MJ seul (sous la carte retournée et en
 * message privé dans le chat).
 */

const CARDS_DIR = "modules/holysheet-voyage-maritime/assets/cartes";

/** Illustration d'une carte : assets/cartes/<id>.webp. */
const img = (id) => `${CARDS_DIR}/${id}.webp`;

export const EVENTS = [
  { id: "vent-dans-le-dos",   name: "Vent dans le dos",      n: 2, fx: "bonus", img: img("vent-dans-le-dos"), gm: "Le vent pousse le navire : le même joueur relance 1D6 tout de suite." },
  { id: "courant-favorable",  name: "Courant favorable",     n: 1, img: img("courant-favorable"), gm: "Avancez de 2 cases dans le sens du courant." },
  { id: "banc-de-dauphins",   name: "Banc de dauphins",      n: 1, img: img("banc-de-dauphins"), gm: "Ils escortent le navire : bon présage, moral au beau fixe." },
  { id: "ciel-degage",        name: "Ciel dégagé",           n: 1, img: img("ciel-degage"), gm: "Une journée calme : repos, soins, réparations légères." },
  { id: "peche-miraculeuse",  name: "Pêche miraculeuse",     n: 1, img: img("peche-miraculeuse"), gm: "Vivres en abondance pour plusieurs jours." },
  { id: "navire-marchand",    name: "Navire marchand",       n: 1, img: img("navire-marchand"), gm: "Commerce, nouvelles ou rumeurs du large." },
  { id: "epave-flottante",    name: "Épave flottante",       n: 1, img: img("epave-flottante"), gm: "Butin possible, mais l'épave peut cacher un piège." },
  { id: "nuit-etoilee",       name: "Nuit étoilée",          n: 1, img: img("nuit-etoilee"), gm: "Le navigateur fait le point : +2 au prochain dé." },
  { id: "bouteille-a-la-mer", name: "Bouteille à la mer",    n: 1, img: img("bouteille-a-la-mer"), gm: "Un message, une carte, un appel à l'aide…" },
  { id: "vent-violent",       name: "Vent violent",          n: 2, fx: "wind", dice: 1, img: img("vent-violent"), gm: "Le vent tourne d'un coup : le joueur relance 1D6 et doit avancer dans le sens du vent." },
  { id: "courant-traitre",    name: "Courant traître",       n: 1, fx: "wind", dice: 1, img: img("courant-traitre"), gm: "Le courant entraîne le navire : le joueur relance 1D6 et doit avancer dans le sens imposé." },
  { id: "calme-plat",         name: "Calme plat",            n: 1, img: img("calme-plat"), gm: "Aucun souffle : le joueur suivant passe son tour." },
  { id: "grain-noir",         name: "Grain noir",            n: 1, img: img("grain-noir"), gm: "Une averse brutale : −1 PV de coque." },
  { id: "voie-d-eau",         name: "Voie d'eau",            n: 1, img: img("voie-d-eau"), gm: "Il faut écoper : −2 PV, ou réparer en RP." },
  { id: "greement-tension",   name: "Gréement sous tension", n: 1, img: img("greement-tension"), gm: "Une drisse cède : réparation ou −1 au prochain dé." },
  { id: "brouillard-epais",   name: "Brouillard épais",      n: 1, img: img("brouillard-epais"), gm: "On n'y voit rien : le prochain déplacement est fait par le MJ." },
  { id: "hauts-fonds",        name: "Hauts-fonds",           n: 1, img: img("hauts-fonds"), gm: "Le bateau est au milieu de hauts-fonds (joué en RP)." },
  { id: "mal-de-mer",         name: "Mal de mer",            n: 1, img: img("mal-de-mer"), gm: "Un membre d'équipage est malade : malus RP." },
  { id: "poisson-brillant",   name: "Poisson brillant",      n: 1, img: img("poisson-brillant"), gm: "Un poisson lumineux suit le navire. Le pêcher ?" },
  { id: "ile-mysterieuse",    name: "Île mystérieuse",       n: 1, img: img("ile-mysterieuse"), gm: "Une île absente des cartes apparaît à l'horizon." },
  { id: "chant-des-sirenes",  name: "Chant des sirènes",     n: 1, img: img("chant-des-sirenes"), gm: "Une mélodie attire l'équipage vers les récifs." },
  { id: "lumieres-sous-l-eau",name: "Lumières sous l'eau",   n: 1, img: img("lumieres-sous-l-eau"), gm: "Des lueurs dansent sous la coque." },
  { id: "naufrage",           name: "Naufragé",              n: 1, img: img("naufrage"), gm: "Un survivant sur un radeau : ami ou piège ?" },
  { id: "serpent-de-mer",     name: "Serpent de mer",        n: 1, img: img("serpent-de-mer"), gm: "Une silhouette immense passe au loin, sans attaquer." },
  { id: "passager-clandestin",name: "Passager clandestin",   n: 1, img: img("passager-clandestin"), gm: "Quelqu'un se cachait dans la cale." },
  { id: "vaisseau-fantome",   name: "Vaisseau fantôme",      n: 1, img: img("vaisseau-fantome"), gm: "Un navire sans équipage croise votre route." },
  { id: "autel-flottant",     name: "Autel flottant",        n: 1, img: img("autel-flottant"), gm: "Une offrande aux dieux dérive : prier, piller ou ignorer ?" },
  { id: "oiseaux-de-terre",   name: "Oiseaux de terre",      n: 1, img: img("oiseaux-de-terre"), gm: "Des oiseaux annoncent une côte proche : indice de cap ou d'escale." }
];

export const DANGERS = [
  { id: "interception-pirate", name: "Interception pirate",   n: 2, img: img("interception-pirate"), gm: "Un navire pirate apparaît. Le MJ le pose et le joue avec 1D6 par tour." },
  { id: "grosse-tempete",      name: "Grosse tempête",        n: 2, fx: "storm", img: img("grosse-tempete"), gm: "Le ciel se déchaîne : pendant un tour complet, le vent impose la direction et tourne entre chaque joueur." },
  { id: "rafale-furieuse",     name: "Rafale furieuse",       n: 1, fx: "wind", dice: 2, img: img("rafale-furieuse"), gm: "Le vent arrache tout : le joueur relance 2D6 et doit avancer dans le sens du vent." },
  { id: "penurie",             name: "Pénurie de nourriture", n: 1, img: img("penurie"), gm: "Les vivres sont gâtés : rationnement, tensions, RP." },
  { id: "malediction",         name: "Malédiction",           n: 1, img: img("malediction"), gm: "Une malédiction s'abat sur l'équipage (joué en RP)." },
  { id: "vague-scelerate",     name: "Vague scélérate",       n: 1, img: img("vague-scelerate"), gm: "Un mur d'eau frappe le navire : −4 PV." },
  { id: "recif-affleurant",    name: "Récif affleurant",      n: 1, img: img("recif-affleurant"), gm: "La coque racle le récif : −3 PV, et le navire est immobilisé un tour." },
  { id: "courroux-d-enlil",    name: "Courroux d'Enlil",     n: 1, img: img("courroux-d-enlil"), gm: "Le dieu des mers exige un tribut, sinon le navire sombre peu à peu." }
];

export const VOYAGE_CARDS = Object.fromEntries(
  [...EVENTS.map((c) => ({ ...c, deck: "event" })), ...DANGERS.map((c) => ({ ...c, deck: "danger" }))].map((c) => [c.id, c])
);

/** Dos de carte de chaque paquet. */
export const VOYAGE_BACKS = {
  event: `${CARDS_DIR}/dos-evenement.webp`,
  danger: `${CARDS_DIR}/dos-danger.webp`
};

/** Paquet complet (ids répétés selon le nombre d'exemplaires). */
export function fullDeck(deck) {
  const list = deck === "danger" ? DANGERS : EVENTS;
  return list.flatMap((c) => Array(c.n).fill(c.id));
}
