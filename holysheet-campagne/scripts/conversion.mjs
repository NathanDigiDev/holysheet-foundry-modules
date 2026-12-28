/** Transforme une fiche de l'application en données Foundry. Sans dépendance à Foundry : testé avec Node. */
const DOCUMENTS = { perso: 'Actor', avance: 'Actor', objet: 'Item', lieu: 'JournalEntry', histoire: 'JournalEntry', quete: 'JournalEntry' };
export const documentDe = (type) => DOCUMENTS[type];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Le MJ peut avoir renommé ses compétences avec ou sans accents : on compare sans accents, casse ni ponctuation. */
export const normal = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const entier = (n, min = 0, max = Infinity) => Math.min(max, Math.max(min, Math.round(Number(n)) || 0));

/* ---------- Textes ---------- */
const blocs = {
  text: ({ html }) => html,
  image: ({ src, titre }, { image }) => (src ? `<p><img src="${esc(image(src))}" alt="${esc(titre)}"></p>` : ''),
  fields: ({ v }) => ('statut' in v ? `<p><strong>Statut :</strong> ${esc(v.statut)}</p>` : ''),
  todo: ({ v }) => (v.length ? `<ul>${v.map((e) => `<li>${e.d ? '☑' : '☐'} ${esc(e.t)}</li>`).join('')}</ul>` : ''),
  stats: () => '',
};
/** Bloc secret de Foundry : seuls le MJ et les propriétaires le voient, même si le document est partagé. */
const secret = (html, { alea }) => `<section class="secret" id="secret-${alea()}">${html}</section>`;

function enHtml(b, corps, i, contexte) {
  const titre = ['text', 'todo'].includes(b.k) && b.titre && !(i === 0 && normal(b.titre) === 'description') ? `<h2>${esc(b.titre)}</h2>` : '';
  return /\bmj\b/.test(normal(b.titre)) ? secret(titre + corps, contexte) : titre + corps;
}
function liens(liste, contexte) {
  if (!liste.length) return '';
  const lignes = liste.map(({ id, nom, texte }) => {
    const uuid = contexte.uuid(id);
    return `<li>${uuid ? `@UUID[${uuid}]{${esc(nom.replace(/[{}]/g, ''))}}` : esc(nom)}${texte ? ` : ${esc(texte)}` : ''}</li>`;
  });
  return secret(`<h2>Liens</h2><ul>${lignes.join('')}</ul>`, contexte);
}

/* ---------- Valeurs de la fiche HolySheet ---------- */
/** Rend { clé du monde: { value } } pour les valeurs dont le nom existe dans ce monde. */
const parCle = (valeurs, connues) => Object.fromEntries(valeurs.flatMap(({ nom, valeur }) => {
  const c = connues.find((x) => normal(x.label) === normal(nom));
  return c ? [[c.key, { value: entier(valeur, 1, 100) }]] : [];
}));
const personnage = ({ pv, max, arm, niv, apt, comp }, monde) => ({
  level: entier(niv),
  resources: { pv: { value: entier(pv), max: entier(max) }, armure: { value: entier(arm) } },
  aptitudeValues: parCle(apt, monde.aptitudes),
  commonSkillValues: parCle(comp, monde.commonSkills),
});
/** « 10 or, 5 argent » devient un prix chiffré si ce monde connaît ces monnaies, sinon il reste en texte. */
function prix(texte, monnaies) {
  const parts = String(texte).split(/[,+;]| et /).map((p) => p.trim()).filter(Boolean).map((p) => {
    const [, n, nom] = /^(\d+)\s*(.+)$/.exec(p) ?? [];
    return { n: Number(n), cle: monnaies.find((m) => nom && normal(m.label) === normal(nom))?.key };
  });
  const compris = parts.length > 0 && parts.every((p) => p.cle);
  // Toutes les monnaies sont écrites, même à zéro : un nouvel import doit effacer l'ancien prix.
  const prices = Object.fromEntries(monnaies.map((m) => [m.key, { amount: 0 }]));
  if (compris) for (const { n, cle } of parts) prices[cle].amount += n;
  return { price: compris ? '' : String(texte).trim(), prices };
}
const categorie = (nom, monde) => monde.itemCategories.find((c) => normal(c) === normal(nom)) ?? nom;
const objet = ({ cat, qte, prix: p, arm }, monde) => ({
  category: categorie(cat, monde),
  quantity: entier(qte),
  armorValue: entier(arm),
  ...prix(p, monde.currencies),
});

/**
 * Rend { document, nom, img, html, system, armure }.
 * contexte : image(src) donne le chemin dans Foundry, uuid(id) celui d'une fiche liée ou null,
 * alea() un identifiant de 16 caractères, monde les réglages du système.
 */
export function convertir(e, contexte) {
  const document = documentDe(e.type);
  const portrait = document === 'JournalEntry' ? null : e.blocs.find((b) => b.k === 'image' && b.src);
  const remplis = e.blocs.filter((b) => b !== portrait).map((b) => [b, blocs[b.k](b, contexte)]).filter(([, corps]) => corps);
  const html = remplis.map(([b, corps], i) => enHtml(b, corps, i, contexte)).join('') + liens(e.liens, contexte);
  const stats = e.blocs.find((b) => b.k === 'stats'), champs = e.blocs.find((b) => b.k === 'fields' && 'cat' in b.v);
  const system = document === 'JournalEntry' ? undefined : {
    description: html,
    ...(document === 'Actor' && stats ? personnage(stats.v, contexte.monde) : {}),
    ...(document === 'Item' && champs ? objet(champs.v, contexte.monde) : {}),
  };
  // HolySheet calcule l'armure d'un personnage à partir de son inventaire : il lui faut un objet.
  const armure = document === 'Actor' && stats ? { category: categorie('Armure', contexte.monde), armorValue: entier(stats.v.arm) } : undefined;
  return { document, nom: e.nom, img: portrait ? contexte.image(portrait.src) : undefined, html, system, armure };
}
