/**
 * Logique pure du Player Journal, sans dépendance à Foundry : elle est testée
 * sous Node (`npm test`). Tout ce qui touche aux documents vit dans store.mjs.
 *
 * Une quête ou une entrée de journal = un JournalEntry natif. Les données du
 * module vivent dans `flags.holysheet-player-journal`. Pourquoi des Journaux
 * natifs plutôt qu'un setting `world` ? Parce que les joueurs doivent pouvoir
 * écrire même sans MJ connecté (décision de cadrage du 11 déc. 2026).
 */

export const MODULE_ID = "holysheet-player-journal";

export const KIND = Object.freeze({ QUEST: "quest", ENTRY: "entry" });

/** Ordre d'affichage des statuts. */
export const STATUSES = Object.freeze(["active", "pending", "done", "failed"]);

/** Statuts rangés dans la section repliée « Terminées et échouées ». */
export const CLOSED_STATUSES = Object.freeze(["done", "failed"]);

export const VISIBILITY = Object.freeze({ ALL: "all", PRIVATE: "private" });

/** Niveaux de propriété de Foundry (CONST.DOCUMENT_OWNERSHIP_LEVELS). */
export const OWNERSHIP = Object.freeze({ NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 });

const asString = (value, fallback = "") => (typeof value === "string" ? value : fallback);

/** Normalise la visibilité : `all` par défaut, liste de joueurs dédoublonnée. */
export function normalizeVisibility(raw) {
  const mode = raw?.mode === VISIBILITY.PRIVATE ? VISIBILITY.PRIVATE : VISIBILITY.ALL;
  const users = Array.isArray(raw?.users) ? [...new Set(raw.users.filter(u => typeof u === "string" && u))] : [];
  return { mode, users };
}

/**
 * Les tâches sont stockées dans un objet indexé par id (et non un tableau)
 * pour que deux joueurs qui cochent deux tâches en même temps ne s'écrasent
 * pas : chaque update ne touche que `tasks.<id>.done`.
 * Une tâche supprimée est marquée `deleted` plutôt qu'effacée : la clé de
 * suppression des flags change entre v13 et v14, on l'évite.
 */
export function normalizeTasks(raw) {
  if (!raw || typeof raw !== "object") return [];
  return Object.entries(raw)
    .filter(([, t]) => t && typeof t === "object" && !t.deleted)
    .map(([id, t]) => ({
      id,
      text: asString(t.text),
      description: asString(t.description),
      done: !!t.done,
      sort: Number.isFinite(t.sort) ? t.sort : 0
    }))
    .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id));
}

/** Données normalisées d'un document du module, ou null s'il n'en est pas un. */
export function normalizeData(flags) {
  if (!flags || (flags.kind !== KIND.QUEST && flags.kind !== KIND.ENTRY)) return null;
  const base = {
    kind: flags.kind,
    creator: asString(flags.creator),
    visibility: normalizeVisibility(flags.visibility)
  };
  if (flags.kind === KIND.QUEST) {
    return {
      ...base,
      status: STATUSES.includes(flags.status) ? flags.status : "active",
      description: asString(flags.description),
      tasks: normalizeTasks(flags.tasks)
    };
  }
  return {
    ...base,
    category: normalizeCategory(flags.category),
    content: asString(flags.content),
    archived: !!flags.archived
  };
}

export function normalizeCategory(value) {
  return asString(value).trim().replace(/\s+/g, " ").slice(0, 60);
}

/** Avancement d'une quête : tâches cochées / total. */
export function progress(tasks) {
  const total = tasks.length;
  const done = tasks.filter(t => t.done).length;
  return { done, total, complete: total > 0 && done === total };
}

/** Prochain rang de tri pour une nouvelle tâche (en fin de liste). */
export function nextSort(tasks) {
  return tasks.reduce((max, t) => Math.max(max, t.sort), 0) + 10;
}

/**
 * Propriété native attendue pour une visibilité donnée.
 * - `all` : tout le monde est propriétaire (tous les joueurs voient et modifient).
 * - `private` : personne par défaut, le créateur et les joueurs ajoutés sont propriétaires.
 */
export function visibilityToOwnership(visibility, creatorId) {
  const vis = normalizeVisibility(visibility);
  const ownership = { default: vis.mode === VISIBILITY.ALL ? OWNERSHIP.OWNER : OWNERSHIP.NONE };
  if (creatorId) ownership[creatorId] = OWNERSHIP.OWNER;
  if (vis.mode === VISIBILITY.PRIVATE) for (const id of vis.users) ownership[id] = OWNERSHIP.OWNER;
  return ownership;
}

/**
 * Vrai si la propriété actuelle donne déjà les mêmes droits que celle
 * attendue. Les entrées des MJ sont ignorées : un MJ voit tout de toute façon.
 */
export function ownershipMatches(current, expected, gmIds = []) {
  const clean = obj => {
    const out = {};
    for (const [key, value] of Object.entries(obj ?? {})) {
      if (gmIds.includes(key)) continue;
      out[key] = Number(value) || 0;
    }
    return out;
  };
  const a = clean(current);
  const b = clean(expected);
  const def = b.default ?? 0;
  if ((a.default ?? 0) !== def) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete("default");
  for (const key of keys) {
    if ((a[key] ?? def) !== (b[key] ?? def)) return false;
  }
  return true;
}

/** Seuls le créateur et le MJ règlent la visibilité (décision du 11 déc. 2026). */
export function canManageVisibility(data, user) {
  if (!data || !user) return false;
  return !!user.isGM || (!!data.creator && data.creator === user.id);
}

/**
 * Range les quêtes par statut : En cours, En attente, puis une section
 * repliée qui regroupe Terminées et Échouées.
 */
export function groupQuests(quests) {
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
  const pick = statuses => quests.filter(q => statuses.includes(q.data.status)).sort(byName);
  return [
    { key: "active", collapsed: false, items: pick(["active"]) },
    { key: "pending", collapsed: false, items: pick(["pending"]) },
    { key: "closed", collapsed: true, items: pick(CLOSED_STATUSES) }
  ];
}

/**
 * Range les entrées par catégorie (ordre alphabétique, « Sans catégorie » en
 * dernier). Les entrées archivées vont dans une section repliée à part.
 */
export function groupEntries(entries) {
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
  const live = entries.filter(e => !e.data.archived);
  const categories = new Map();
  for (const entry of live) {
    const key = entry.data.category;
    if (!categories.has(key)) categories.set(key, []);
    categories.get(key).push(entry);
  }
  const groups = [...categories.entries()]
    .sort(([a], [b]) => (a === "") - (b === "") || a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map(([category, items]) => ({ key: "category", category, collapsed: false, items: items.sort(byName) }));
  const archived = entries.filter(e => e.data.archived).sort(byName);
  if (archived.length) groups.push({ key: "archived", collapsed: true, items: archived });
  return groups;
}

/** Catégories connues (pour la liste de suggestions), sans doublon ni vide. */
export function knownCategories(entries) {
  const seen = new Map();
  for (const entry of entries) {
    const c = entry.data.category;
    if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/** Garde la position d'un élément flottant dans l'écran. */
export function clampPosition(pos, size, viewport, margin = 4) {
  const maxLeft = Math.max(margin, viewport.width - size.width - margin);
  const maxTop = Math.max(margin, viewport.height - size.height - margin);
  return {
    left: Math.round(Math.min(Math.max(Number(pos?.left) || 0, margin), maxLeft)),
    top: Math.round(Math.min(Math.max(Number(pos?.top) || 0, margin), maxTop))
  };
}
