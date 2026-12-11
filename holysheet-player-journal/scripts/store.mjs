/**
 * Accès aux documents : création, modification, visibilité, garde-fous.
 *
 * Principe des droits :
 * - les joueurs ont besoin du droit « Créer des journaux » (JOURNAL_CREATE) ;
 * - la visibilité voulue est écrite dans les flags (un propriétaire peut
 *   toujours modifier les flags) puis traduite en propriété native. Si
 *   Foundry refuse à un joueur de toucher à `ownership`, le MJ actif
 *   l'applique dès qu'il voit passer la modification (ou à sa connexion).
 */
import {
  KIND, MODULE_ID, VISIBILITY, canManageVisibility, nextSort, normalizeCategory, normalizeData,
  normalizeVisibility, ownershipMatches, visibilityToOwnership
} from "./model.mjs";
import { localize } from "./settings.mjs";

const FOLDER_FLAG = "folder";

/** Une fois qu'une modification de propriété a été refusée, on laisse faire le MJ. */
let ownershipDenied = false;

/** Données du module d'un JournalEntry, ou null. */
export function getData(doc) {
  return normalizeData(doc?.flags?.[MODULE_ID]);
}

export function isJournalDoc(doc) {
  return !!getData(doc);
}

/** Tous les documents du module visibles par `user` (le MJ voit tout). */
export function listDocs(kind, user = game.user) {
  const out = [];
  for (const doc of game.journal ?? []) {
    const data = getData(doc);
    if (!data || data.kind !== kind) continue;
    if (!user.isGM && !doc.testUserPermission(user, "OBSERVER")) continue;
    out.push({ doc, id: doc.id, name: doc.name, data });
  }
  return out;
}

export function canCreate() {
  return game.user.isGM || game.user.can("JOURNAL_CREATE");
}

function gmIds() {
  return game.users.filter(u => u.isGM).map(u => u.id);
}

/** Dossier dédié (créé par le MJ) qui range tous les documents du module. */
export function findFolder() {
  return game.folders?.find(f => f.type === "JournalEntry" && f.getFlag(MODULE_ID, FOLDER_FLAG)) ?? null;
}

export async function ensureFolder() {
  if (!game.user.isGM || findFolder()) return;
  await Folder.create({
    name: "Player Journal",
    type: "JournalEntry",
    flags: { [MODULE_ID]: { [FOLDER_FLAG]: true } }
  });
}

/* ---- Création ------------------------------------------------------------ */

export async function createDoc(kind, { name, category } = {}) {
  if (!canCreate()) {
    ui.notifications.warn(localize("Notify.NoCreatePermission"));
    return null;
  }
  const visibility = { mode: VISIBILITY.ALL, users: [] };
  const flags = { kind, creator: game.user.id, visibility };
  if (kind === KIND.QUEST) Object.assign(flags, { status: "active", description: "", tasks: {} });
  else Object.assign(flags, { category: normalizeCategory(category), content: "", archived: false });

  const data = {
    name: name || localize(kind === KIND.QUEST ? "NewQuest" : "NewEntry"),
    folder: findFolder()?.id ?? null,
    flags: { [MODULE_ID]: flags }
  };
  const withOwnership = { ...data, ownership: visibilityToOwnership(visibility, game.user.id) };
  if (game.user.isGM || !ownershipDenied) {
    try {
      return await JournalEntry.create(withOwnership);
    } catch (err) {
      console.warn(`${MODULE_ID} | création avec propriété refusée, le MJ l'appliquera`, err);
      ownershipDenied = true;
    }
  }
  return JournalEntry.create(data);
}

/* ---- Modifications ------------------------------------------------------- */

export function updateFlags(doc, changes) {
  const update = {};
  for (const [path, value] of Object.entries(changes)) update[`flags.${MODULE_ID}.${path}`] = value;
  return doc.update(update);
}

export function rename(doc, name) {
  const clean = String(name ?? "").trim();
  if (!clean || clean === doc.name) return null;
  return doc.update({ name: clean });
}

export function addTask(doc, text) {
  const clean = String(text ?? "").trim();
  if (!clean) return null;
  const data = getData(doc);
  const id = foundry.utils.randomID(12);
  return updateFlags(doc, { [`tasks.${id}`]: { text: clean, description: "", done: false, sort: nextSort(data.tasks) } });
}

export function setTask(doc, taskId, changes) {
  const update = {};
  for (const [key, value] of Object.entries(changes)) update[`tasks.${taskId}.${key}`] = value;
  return updateFlags(doc, update);
}

export function deleteTask(doc, taskId) {
  return setTask(doc, taskId, { deleted: true });
}

/** Retrait côté joueur : une quête passe en Terminée, une entrée est archivée. */
export function retire(doc) {
  const data = getData(doc);
  if (data.kind === KIND.QUEST) return updateFlags(doc, { status: "done" });
  return updateFlags(doc, { archived: true });
}

/** Suppression définitive : MJ uniquement. */
export async function destroy(doc) {
  if (!game.user.isGM) return null;
  const DialogV2 = foundry.applications.api.DialogV2;
  const ok = await DialogV2.confirm({
    window: { title: localize("Actions.Delete") },
    content: `<p>${game.i18n.format("PLAYER_JOURNAL.Confirm.Delete", { name: foundry.utils.escapeHTML?.(doc.name) ?? doc.name })}</p>`
  });
  if (ok) return doc.delete();
  return null;
}

/* ---- Visibilité ---------------------------------------------------------- */

export async function setVisibility(doc, visibility) {
  const data = getData(doc);
  if (!canManageVisibility(data, game.user)) return;
  const vis = normalizeVisibility(visibility);
  await updateFlags(doc, { visibility: vis });
  await applyOwnership(doc);
}

/**
 * Traduit la visibilité des flags en propriété native. Remplace l'objet
 * entier (`recursive: false`) pour qu'un joueur retiré perde bien l'accès.
 */
export async function applyOwnership(doc) {
  const data = getData(doc);
  if (!data) return;
  const expected = visibilityToOwnership(data.visibility, data.creator);
  if (ownershipMatches(doc.ownership, expected, gmIds())) return;
  if (!game.user.isGM) {
    if (ownershipDenied) return notifyPending();
    try {
      await doc.update({ ownership: expected }, { recursive: false, diff: false });
      return;
    } catch (err) {
      console.warn(`${MODULE_ID} | propriété refusée au joueur, le MJ l'appliquera`, err);
      ownershipDenied = true;
      return notifyPending();
    }
  }
  await doc.update({ ownership: expected }, { recursive: false, diff: false });
}

function notifyPending() {
  if (!game.users.activeGM) ui.notifications.info(localize("Notify.VisibilityPending"));
}

/** Le MJ actif (un seul, pour éviter les doublons) remet la propriété en ordre. */
function isResponsibleGM() {
  return game.user.isGM && game.users.activeGM?.id === game.user.id;
}

export async function reconcileAll() {
  if (!isResponsibleGM()) return;
  for (const doc of game.journal ?? []) {
    if (!isJournalDoc(doc)) continue;
    try {
      await applyOwnership(doc);
    } catch (err) {
      console.error(`${MODULE_ID} | réconciliation impossible pour ${doc.name}`, err);
    }
  }
}

export function reconcileOne(doc) {
  if (!isResponsibleGM() || !isJournalDoc(doc)) return;
  applyOwnership(doc).catch(err => console.error(`${MODULE_ID} | réconciliation impossible`, err));
}

/* ---- Garde-fous ------------------------------------------------------------ */

/**
 * Hooks `pre*` : ils tournent sur le client qui fait la demande, ce qui suffit
 * pour l'interface du module et l'onglet Journal natif (où nos documents sont
 * de toute façon masqués).
 */
export function registerGuards() {
  Hooks.on("preDeleteJournalEntry", (doc, _options, userId) => {
    if (!isJournalDoc(doc)) return true;
    if (game.users.get(userId)?.isGM) return true;
    ui.notifications.warn(localize("Notify.OnlyGMDeletes"));
    return false;
  });

  Hooks.on("preUpdateJournalEntry", (doc, changes, _options, userId) => {
    const data = getData(doc);
    if (!data) return true;
    const user = game.users.get(userId);
    if (!user || user.isGM) return true;
    // Personne d'autre que le MJ ne change le créateur.
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.creator`)) return false;
    const touchesVisibility = foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.visibility`) || ("ownership" in changes);
    if (touchesVisibility && !canManageVisibility(data, user)) {
      ui.notifications.warn(localize("Notify.OnlyCreatorVisibility"));
      return false;
    }
    return true;
  });
}

/* ---- Préférences par joueur ---------------------------------------------- */

/** Quêtes suivies : flag de l'utilisateur, pour le retrouver sur tous ses appareils. */
export function getFollowed(user = game.user) {
  const list = user.getFlag(MODULE_ID, "followed");
  return Array.isArray(list) ? list : [];
}

export function toggleFollow(docId) {
  const list = getFollowed();
  const next = list.includes(docId) ? list.filter(id => id !== docId) : [...list, docId];
  return game.user.setFlag(MODULE_ID, "followed", next);
}
