/** Crée ou met à jour les documents du monde ouvert. */
import { convertir, documentDe } from './conversion.mjs';

export const ID = 'holysheet-campagne';
const cleDe = (campagne, id) => `${campagne.id}.${id}`;
const collection = (e) => game.collections.get(documentDe(e.type));

/** Document déjà créé pour cette fiche. Le nom ne compte pas : le MJ a pu le changer. */
export const dejaImporte = (campagne, e) => collection(e).find((d) => d.flags[ID]?.source === cleDe(campagne, e.id));

/* ---------- Images ---------- */
async function creerDossier(FilePicker, chemin) {
  let actuel = '';
  for (const partie of chemin.split('/')) {
    const { dirs } = await FilePicker.browse('data', actuel);
    actuel = actuel ? `${actuel}/${partie}` : partie;
    if (!dirs.some((d) => decodeURIComponent(d) === actuel)) await FilePicker.createDirectory('data', actuel);
  }
}
/** Envoie les images utiles. Leur nom vient de leur contenu : une image déjà présente n'est pas renvoyée. */
async function envoyerImages(source, elements) {
  const voulues = new Set(elements.flatMap((e) => e.blocs).map((b) => b.src).filter((s) => /^images\/[\w-]+\.\w+$/.test(s ?? '')));
  const chemins = new Map();
  if (!voulues.size) return chemins;
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  const dossier = `worlds/${game.world.id}/${ID}`;
  await creerDossier(FilePicker, dossier);
  const presentes = new Set((await FilePicker.browse('data', dossier)).files.map((f) => f.split('/').pop()));
  for (const src of voulues) {
    const nom = src.split('/').pop();
    if (!presentes.has(nom)) {
      const blob = await source.image(src);
      const envoi = await FilePicker.upload('data', dossier, new File([blob], nom, { type: blob.type }), {}, { notify: false });
      if (!envoi?.path) throw new Error(game.i18n.format('HSC.Erreur.Image', { nom }));
      chemins.set(src, envoi.path);
    } else chemins.set(src, `${dossier}/${nom}`);
  }
  return chemins;
}

/* ---------- Dossiers et copies ---------- */
/** Un dossier au nom de la campagne, puis les mêmes dossiers que dans l'application. */
async function ranger(type, noms) {
  let parent = null;
  for (const name of noms.slice(0, CONST.FOLDER_MAX_DEPTH)) {
    parent = game.folders.find((f) => f.type === type && f.name === name && (f.folder?.id ?? null) === (parent?.id ?? null))
      ?? await Folder.implementation.create({ name, type, folder: parent?.id ?? null });
  }
  return parent?.id ?? null;
}
/** « …_old », puis « …_old2 » si une copie existe déjà. */
export function nomCopie(doc) {
  const noms = new Set(doc.collection.map((d) => d.name));
  let nom = `${doc.name}_old`;
  for (let i = 2; noms.has(nom); i++) nom = `${doc.name}_old${i}`;
  return nom;
}
/** Garde la version actuelle sous un autre nom. La copie n'est plus reliée à l'application. */
async function copier(doc) {
  const donnees = { ...doc.toObject(), name: nomCopie(doc) };
  delete donnees._id;
  delete donnees.flags[ID];
  return doc.constructor.create(donnees);
}

/* ---------- Création et mise à jour ---------- */
const page = (d) => ({ name: d.nom, type: 'text', text: { content: d.html, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML }, title: { show: false }, flags: { [ID]: { page: true } } });

const objetArmure = ({ armure }) => ({ name: 'Armure', type: 'equipment', system: armure, flags: { [ID]: { armure: true } } });

async function creer(d, _id, source, folder) {
  const donnees = { _id, name: d.nom, folder, flags: { [ID]: { source } } };
  if (d.document === 'JournalEntry') donnees.pages = [page(d)];
  else Object.assign(donnees, { type: d.document === 'Item' ? 'equipment' : 'npc', system: d.system });
  if (d.armure?.armorValue) donnees.items = [objetArmure(d)];
  if (d.img) donnees.img = d.img;
  if (d.img && d.document === 'Actor') donnees.prototypeToken = { texture: { src: d.img } };
  return getDocumentClass(d.document).create(donnees, { keepId: true });
}
/** Seul ce qui vient de l'application change : inventaire, droits et pages ajoutées par le MJ restent en place. */
async function mettreAJour(doc, d) {
  await copier(doc);
  if (d.document === 'JournalEntry') {
    const notre = doc.pages.find((p) => p.flags[ID]?.page);
    if (notre) await notre.update({ name: d.nom, 'text.content': d.html });
    else await doc.createEmbeddedDocuments('JournalEntryPage', [page(d)]);
    return doc.update({ name: d.nom });
  }
  if (d.armure) {
    const notre = doc.items.find((i) => i.flags[ID]?.armure);
    if (notre) await notre.update({ 'system.armorValue': d.armure.armorValue });
    else if (d.armure.armorValue) await doc.createEmbeddedDocuments('Item', [objetArmure(d)]);
  }
  const donnees = { name: d.nom, system: d.system };
  if (d.img) donnees.img = d.img;
  if (d.img && d.document === 'Actor' && doc.prototypeToken.texture.src === doc.img) donnees.prototypeToken = { texture: { src: d.img } };
  return doc.update(donnees);
}

/**
 * Importe les fiches choisies. Un échec n'arrête pas les autres.
 * Rend { faits: [{ e, doc }], echecs: [{ e, erreur }] }.
 */
export async function importer(source, { campagne, elements }, choisies, avancer) {
  const lot = elements.filter((e) => choisies.has(e.id));
  // Les identifiants sont fixés d'avance : deux fiches importées ensemble peuvent se citer l'une l'autre.
  const ids = new Map(elements.map((e) => [e.id, dejaImporte(campagne, e)?.id ?? (choisies.has(e.id) ? foundry.utils.randomID() : null)]));
  const genres = new Map(elements.map((e) => [e.id, documentDe(e.type)]));
  const uuid = (id) => {
    if (ids.get(id)) return `${genres.get(id)}.${ids.get(id)}`;
    // Une fiche liée importée une autre fois n'est plus dans la liste d'attente.
    for (const genre of ['Actor', 'Item', 'JournalEntry']) {
      const d = game.collections.get(genre).find((x) => x.flags[ID]?.source === cleDe(campagne, id));
      if (d) return d.uuid;
    }
    return null;
  };
  const chemins = await envoyerImages(source, lot);
  const monde = Object.fromEntries(['aptitudes', 'commonSkills', 'itemCategories', 'currencies'].map((k) => [k, game.settings.get('holysheet', k)]));
  const contexte = { image: (src) => chemins.get(src) ?? '', uuid, alea: () => foundry.utils.randomID(), monde };

  const faits = [], echecs = [];
  for (const [i, e] of lot.entries()) {
    avancer(i, lot.length);
    try {
      const d = convertir(e, contexte), ancien = dejaImporte(campagne, e);
      const doc = ancien ? await mettreAJour(ancien, d) ?? ancien
        : await creer(d, ids.get(e.id), cleDe(campagne, e.id), await ranger(d.document, [campagne.nom, ...e.dossiers]));
      faits.push({ e, doc });
    } catch (erreur) {
      console.error(`${ID} | ${e.nom}`, erreur);
      echecs.push({ e, erreur });
    }
  }
  if (faits.length) await source.terminer(campagne.id, faits.map(({ e }) => e.id));
  return { faits, echecs };
}
