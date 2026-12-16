/**
 * HolySheet Theater — jeux d'illustrations.
 *
 * Un « jeu » = les images d'un acteur existant, une par expression. Il est
 * stocké dans les flags de l'acteur (`flags.holysheet-theater.set.images`).
 * On écrit TOUJOURS les 8 clés (chaîne vide si pas d'image) : `setFlag`
 * fusionne les objets, donc une clé omise garderait son ancienne valeur.
 */

import { MODULE_ID, EXPRESSIONS } from "./constants.mjs";

export function getImages(actor) {
  return actor?.getFlag(MODULE_ID, "set")?.images ?? {};
}

/** Vrai si l'acteur a un jeu utilisable (au minimum l'image Neutre). */
export function hasSet(actor) {
  return Boolean(getImages(actor).neutral);
}

/** Acteurs qui ont un jeu, triés par nom. */
export function listSetActors() {
  return game.actors.filter(hasSet).sort((a, b) => a.name.localeCompare(b.name));
}

/** Image d'une expression, avec repli sur Neutre si elle n'a pas d'image. */
export function imageFor(actor, expression) {
  const images = getImages(actor);
  return images[expression] || images.neutral || null;
}

/** Expressions qui ont réellement une image (celles proposées dans la roue). */
export function availableExpressions(actor) {
  const images = getImages(actor);
  return EXPRESSIONS.filter((e) => images[e.id]);
}

export async function saveSet(actor, images) {
  const full = Object.fromEntries(EXPRESSIONS.map((e) => [e.id, images[e.id] || ""]));
  await actor.setFlag(MODULE_ID, "set", { images: full });
}

export async function deleteSet(actor) {
  await actor.unsetFlag(MODULE_ID, "set");
}

/** Dossier de téléversement propre au monde et à l'acteur. */
export function uploadDir(actor) {
  return `worlds/${game.world.id}/${MODULE_ID}/${actor.id}`;
}
