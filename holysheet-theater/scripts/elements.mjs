/**
 * HolySheet Theater — éléments de scène (décor, objets).
 *
 * Demande du 16 déc. : à côté des acteurs, des « éléments » qui ne sont liés
 * à aucun acteur Foundry : un nom, une variante de base « Normal » puis autant
 * de variantes qu'on veut (porte ouverte, coffre vide…), chacune avec son image.
 *
 * Stockage : réglage de monde (comme les troupes), car un élément n'appartient
 * à aucun document. Forme d'un élément :
 *   { id, name, variants: [{ id, name, src }], pool: [src], players: [userId] }
 * - variants[0] est toujours la base (id BASE_VARIANT), elle doit avoir une image ;
 * - pool = images importées pas encore attribuées à une variante (conservées
 *   d'une édition à l'autre, pour pouvoir les attribuer plus tard) ;
 * - players = joueurs autorisés à changer la variante (le MJ peut toujours).
 */

import { MODULE_ID, BASE_VARIANT, localize, format } from "./constants.mjs";

const SETTING = "elements";
const { DialogV2 } = foundry.applications.api;

export function registerElementSetting(onChange) {
  game.settings.register(MODULE_ID, SETTING, {
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange
  });
}

export function getElements() {
  return foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? []);
}

export function getElement(id) {
  return getElements().find((e) => e.id === id) ?? null;
}

/** Éléments utilisables (variante de base illustrée), triés par nom. */
export function listElements() {
  return getElements().filter(isUsable).sort((a, b) => a.name.localeCompare(b.name));
}

export function isUsable(element) {
  return Boolean(element?.variants?.[0]?.src);
}

/** Variantes qui ont une image (celles proposées au clic droit). */
export function availableVariants(element) {
  return (element?.variants ?? []).filter((v) => v.src);
}

/** Image d'une variante, avec repli sur la base. */
export function variantSrc(element, variantId) {
  const variants = element?.variants ?? [];
  return variants.find((v) => v.id === variantId)?.src || variants[0]?.src || null;
}

/** Le MJ peut toujours ; un joueur seulement s'il a été autorisé sur cet élément. */
export function canUseElement(user, element) {
  if (!element) return false;
  return user.isGM || (element.players ?? []).includes(user.id);
}

/** Élément neuf, pas encore enregistré (l'éditeur s'en sert comme brouillon). */
export function newElement() {
  return {
    id: foundry.utils.randomID(),
    name: "",
    variants: [{ id: BASE_VARIANT, name: localize("HST.Element.Base"), src: "" }],
    pool: [],
    players: []
  };
}

export async function saveElement(element) {
  const elements = getElements();
  const index = elements.findIndex((e) => e.id === element.id);
  if (index >= 0) elements[index] = element;
  else elements.push(element);
  await game.settings.set(MODULE_ID, SETTING, elements);
}

export async function deleteElement(id) {
  const element = getElement(id);
  if (!element) return;
  const ok = await DialogV2.confirm({
    window: { title: localize("HST.Element.DeleteTitle") },
    content: `<p>${format("HST.Element.DeleteContent", { name: foundry.utils.escapeHTML(element.name) })}</p>`,
    rejectClose: false
  });
  if (ok) await game.settings.set(MODULE_ID, SETTING, getElements().filter((e) => e.id !== id));
}

/** Dossier de téléversement propre au monde et à l'élément. */
export function elementUploadDir(element) {
  return `worlds/${game.world.id}/${MODULE_ID}/elements/${element.id}`;
}
