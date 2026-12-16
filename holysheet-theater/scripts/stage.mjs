/**
 * HolySheet Theater — personnages posés sur la carte.
 *
 * Décision du 15 déc. 2026 : les personnages sont POSÉS SUR LA CARTE (ils
 * bougent et zooment avec elle). On s'appuie donc sur les TUILES natives de
 * Foundry : déplacement, redimensionnement et sauvegarde par scène sont gérés
 * par le cœur, et les joueurs ne peuvent pas déplacer une tuile. Une tuile du
 * module est reconnue à son flag `flags.holysheet-theater.actorId` (personnage)
 * ou `flags.holysheet-theater.elementId` (élément de scène, depuis la 0.3.0).
 *
 * Changer d'expression = changer l'image de la tuile. Un joueur n'a pas le
 * droit de modifier une tuile : il passe par le MJ actif via socket.
 */

import { MODULE_ID, SOCKET, EXPRESSIONS, localize, format } from "./constants.mjs";
import { imageFor } from "./sets.mjs";
import { getElement, variantSrc, canUseElement } from "./elements.mjs";

/* -------------------------------------------- */
/*  Lecture                                     */
/* -------------------------------------------- */

/** Tuile du module : un personnage (flag actorId) ou un élément de scène (flag elementId). */
export function isTheaterTile(tileDoc) {
  return isActorTile(tileDoc) || isElementTile(tileDoc);
}

export function isActorTile(tileDoc) {
  return Boolean(tileDoc?.getFlag?.(MODULE_ID, "actorId"));
}

export function isElementTile(tileDoc) {
  return Boolean(tileDoc?.getFlag?.(MODULE_ID, "elementId"));
}

export function tileActor(tileDoc) {
  return game.actors.get(tileDoc?.getFlag?.(MODULE_ID, "actorId")) ?? null;
}

export function tileElement(tileDoc) {
  return getElement(tileDoc?.getFlag?.(MODULE_ID, "elementId"));
}

/**
 * Nom affiché au SURVOL. Vide pour un élément : demande du 16 déc., le décor
 * n'a pas d'étiquette (une chaîne vide masque le panneau).
 */
export function tileName(tileDoc) {
  if (isElementTile(tileDoc)) return "";
  return tileActor(tileDoc)?.name ?? tileDoc?.getFlag?.(MODULE_ID, "name") ?? "";
}

/** Nom pour les titres de menus (acteur ou élément). */
export function tileLabel(tileDoc) {
  if (isElementTile(tileDoc)) return tileElement(tileDoc)?.name ?? tileDoc.getFlag(MODULE_ID, "name") ?? "";
  return tileName(tileDoc);
}

/**
 * Rectangle affiché d'une tuile, coin haut-gauche compris.
 * Piège v14 : x/y d'une tuile désignent son point d'ANCRAGE (le centre par
 * défaut, texture.anchorX/Y = 0.5), pas son coin haut-gauche.
 */
export function tileRect(tileDoc) {
  const { x, y, width, height } = tileDoc;
  const ax = tileDoc.texture?.anchorX ?? 0.5;
  const ay = tileDoc.texture?.anchorY ?? 0.5;
  return { left: x - width * ax, top: y - height * ay, width, height, ax, ay };
}

/** Le MJ change toutes les expressions ; un joueur, celles des acteurs qu'il possède. */
export function canChangeExpression(user, tileDoc) {
  if (!isActorTile(tileDoc)) return false;
  if (user.isGM) return true;
  const actor = tileActor(tileDoc);
  return Boolean(actor?.testUserPermission(user, "OWNER"));
}

/** Variante d'un élément : le MJ, ou un joueur autorisé dans l'éditeur de l'élément. */
export function canChangeVariant(user, tileDoc) {
  if (!isElementTile(tileDoc)) return false;
  return canUseElement(user, tileElement(tileDoc));
}

/* -------------------------------------------- */
/*  Pose sur la carte (MJ)                      */
/* -------------------------------------------- */

const loadTex = (src) => (foundry.canvas?.loadTexture ?? globalThis.loadTexture)(src);

/** Taille par défaut : hauteur réglée en cases (réglage `setting`), largeur selon l'image. */
async function sizeFor(src, setting, fallback) {
  const tex = await loadTex(src).catch(() => null);
  const ratio = tex?.width && tex?.height ? tex.width / tex.height : 0.75;
  const height = Math.max(0.5, Number(game.settings.get(MODULE_ID, setting)) || fallback) * canvas.dimensions.size;
  return { width: Math.round(height * ratio), height: Math.round(height) };
}

function topSort() {
  // Au-dessus des autres tuiles existantes, pour ne pas être caché par un décor.
  return Math.max(0, ...canvas.tiles.placeables.map((t) => t.document.sort ?? 0));
}

/** Ce qu'il faut pour poser un acteur : image Neutre, taille, flags. */
async function actorEntry(actorId) {
  const actor = game.actors.get(actorId);
  const src = imageFor(actor, "neutral");
  if (!actor || !src) return null;
  return {
    name: actor.name,
    src,
    size: await sizeFor(src, "portraitHeight", 4),
    flags: { actorId: actor.id, name: actor.name, expression: "neutral" }
  };
}

/** Ce qu'il faut pour poser un élément : variante de base, taille, flags. */
async function elementEntry(elementId) {
  const element = getElement(elementId);
  const variant = element?.variants?.[0];
  if (!variant?.src) return null;
  return {
    name: element.name,
    src: variant.src,
    size: await sizeFor(variant.src, "elementHeight", 2),
    flags: { elementId: element.id, name: element.name, variant: variant.id }
  };
}

function tileData(entry, center, sort) {
  return {
    // Ancre au centre (défaut v14) : x/y = centre de l'image.
    texture: { src: entry.src, anchorX: 0.5, anchorY: 0.5 },
    x: Math.round(center.x),
    y: Math.round(center.y),
    width: entry.size.width,
    height: entry.size.height,
    sort,
    flags: { [MODULE_ID]: entry.flags }
  };
}

/**
 * Pose une rangée d'images d'un geste : côte à côte, la rangée centrée sur le
 * point de dépôt, en une seule création (une seule mise à jour réseau).
 * Foundry ramène une tuile dans les limites de la scène : on décale donc la
 * rangée entière si elle déborde, sinon les images du bord s'empileraient.
 */
async function placeRow(entries, point) {
  entries = entries.filter(Boolean);
  if (!game.user.isGM || !canvas.scene || !entries.length) return [];

  const gap = entries.length > 1 ? Math.round(canvas.dimensions.size * 0.25) : 0;
  const total = entries.reduce((sum, e) => sum + e.size.width, 0) + gap * (entries.length - 1);
  const { width: sceneW, height: sceneH } = canvas.dimensions;
  let left = point.x - total / 2;
  left = Math.min(Math.max(0, left), Math.max(0, sceneW - total));
  const tallest = Math.max(...entries.map((e) => e.size.height));
  const y = Math.min(Math.max(tallest / 2, point.y), Math.max(tallest / 2, sceneH - tallest / 2));

  let sort = topSort();
  const data = entries.map((e) => {
    const center = { x: left + e.size.width / 2, y };
    left += e.size.width + gap;
    return tileData(e, center, ++sort);
  });
  return canvas.scene.createEmbeddedDocuments("Tile", data);
}

/** Crée la tuile d'un acteur, centrée sur le point de dépôt, en expression Neutre. */
export async function placeActor(actorId, point) {
  const entry = await actorEntry(actorId);
  const [tile] = await placeRow([entry], point);
  if (tile) ui.notifications.info(format("HST.Notify.Placed", { name: entry.name }));
  return tile ?? null;
}

/** Crée la tuile d'un élément de scène, dans sa variante de base. */
export async function placeElement(elementId, point) {
  const entry = await elementEntry(elementId);
  const [tile] = await placeRow([entry], point);
  if (tile) ui.notifications.info(format("HST.Notify.ElementPlaced", { name: entry.name }));
  return tile ?? null;
}

/** Pose toute une troupe : les membres côte à côte. */
export async function placeTroupe(actorIds, point, troupeName) {
  const entries = [];
  for (const id of actorIds) entries.push(await actorEntry(id));
  const tiles = await placeRow(entries, point);
  if (tiles.length) ui.notifications.info(format("HST.Notify.TroupePlaced", { name: troupeName, count: tiles.length }));
  return tiles;
}

/** Pose un groupe de scène : ses acteurs puis ses éléments, côte à côte. */
export async function placeGroup(group, point) {
  const entries = [];
  for (const id of group.actors ?? []) entries.push(await actorEntry(id));
  for (const id of group.elements ?? []) entries.push(await elementEntry(id));
  const tiles = await placeRow(entries, point);
  if (tiles.length) ui.notifications.info(format("HST.Notify.GroupPlaced", { name: group.name, count: tiles.length }));
  return tiles;
}

/* -------------------------------------------- */
/*  Expressions                                 */
/* -------------------------------------------- */

/** Point d'entrée commun MJ / joueur. */
export async function requestExpression(tileDoc, expression) {
  if (!canChangeExpression(game.user, tileDoc)) return;
  if (game.user.isGM) return applyExpression(tileDoc, expression);

  if (!game.users.activeGM) {
    ui.notifications.warn(localize("HST.Notify.NoGM"));
    return;
  }
  game.socket.emit(SOCKET, {
    action: "setExpression",
    sceneId: tileDoc.parent?.id,
    tileId: tileDoc.id,
    expression
  });
}

export async function applyExpression(tileDoc, expression) {
  if (!EXPRESSIONS.some((e) => e.id === expression)) return;
  const src = imageFor(tileActor(tileDoc), expression);
  if (!src) return;
  if (tileDoc.texture?.src === src && tileDoc.getFlag(MODULE_ID, "expression") === expression) return;
  await tileDoc.update({ "texture.src": src, [`flags.${MODULE_ID}.expression`]: expression });
}

/* -------------------------------------------- */
/*  Variantes des éléments                      */
/* -------------------------------------------- */

/** Point d'entrée commun MJ / joueur autorisé. */
export async function requestVariant(tileDoc, variantId) {
  if (!canChangeVariant(game.user, tileDoc)) return;
  if (game.user.isGM) return applyVariant(tileDoc, variantId);

  if (!game.users.activeGM) {
    ui.notifications.warn(localize("HST.Notify.NoGMVariant"));
    return;
  }
  game.socket.emit(SOCKET, {
    action: "setVariant",
    sceneId: tileDoc.parent?.id,
    tileId: tileDoc.id,
    variant: variantId
  });
}

export async function applyVariant(tileDoc, variantId) {
  const element = tileElement(tileDoc);
  if (!element?.variants?.some((v) => v.id === variantId)) return;
  const src = variantSrc(element, variantId);
  if (!src) return;
  if (tileDoc.texture?.src === src && tileDoc.getFlag(MODULE_ID, "variant") === variantId) return;
  await tileDoc.update({ "texture.src": src, [`flags.${MODULE_ID}.variant`]: variantId });
}

/* -------------------------------------------- */
/*  Ordre d'affichage (MJ, mode édition)        */
/* -------------------------------------------- */

/**
 * Demande du 16 déc. : choisir qui est devant qui (acteurs et éléments).
 * Foundry dessine les tuiles d'une même élévation dans l'ordre de `sort`.
 * On ne compare qu'aux tuiles de même élévation qui CHEVAUCHENT celle-ci :
 * « avancer d'un cran » passe alors devant la prochaine image visible, et pas
 * devant une tuile à l'autre bout de la carte (ce qui ne changerait rien à l'œil).
 * Toutes les tuiles comptent (décors natifs compris).
 */
export async function arrangeTile(tileDoc, mode) {
  if (!game.user.isGM || !tileDoc?.parent) return;
  const scene = tileDoc.parent;
  const me = tileRect(tileDoc);
  const overlaps = (other) => {
    const r = tileRect(other);
    return r.left < me.left + me.width && me.left < r.left + r.width && r.top < me.top + me.height && me.top < r.top + r.height;
  };
  const others = scene.tiles.filter((t) => t.id !== tileDoc.id && t.elevation === tileDoc.elevation && overlaps(t));
  const mine = tileDoc.sort ?? 0;
  const sorts = others.map((t) => t.sort ?? 0);
  let sort = null;

  if (mode === "front") {
    const max = Math.max(mine, ...sorts);
    if (sorts.some((v) => v >= mine)) sort = max + 1;
  } else if (mode === "back") {
    const min = Math.min(mine, ...sorts);
    if (sorts.some((v) => v <= mine)) sort = min - 1;
  } else if (mode === "forward") {
    // Plus proche voisin au-dessus (ou à égalité) : on passe juste devant lui.
    const above = sorts.filter((v) => v >= mine).sort((a, b) => a - b)[0];
    if (above !== undefined) sort = above + 1;
  } else if (mode === "backward") {
    const below = sorts.filter((v) => v <= mine).sort((a, b) => b - a)[0];
    if (below !== undefined) sort = below - 1;
  }
  if (sort === null) return ui.notifications.info(localize(`HST.Order.Already.${mode}`));

  // Avancer d'un cran : les tuiles qui étaient au-dessus du voisin doivent le rester.
  // On décale donc d'un cran tout ce qui est >= la nouvelle valeur (sauf soi).
  const updates = [{ _id: tileDoc.id, sort }];
  if (mode === "forward" || mode === "backward") {
    const dir = mode === "forward" ? 1 : -1;
    for (const t of scene.tiles) {
      if (t.id === tileDoc.id || t.elevation !== tileDoc.elevation) continue;
      const v = t.sort ?? 0;
      if ((dir > 0 && v >= sort) || (dir < 0 && v <= sort)) updates.push({ _id: t.id, sort: v + dir });
    }
  }
  await scene.updateEmbeddedDocuments("Tile", updates);
}

export async function removeTile(tileDoc) {
  if (!game.user.isGM) return;
  await tileDoc.delete();
}

/**
 * Réception côté MJ. Seul le MJ ACTIF traite la demande (évite les doublons
 * quand plusieurs MJ sont connectés) et revérifie le droit du joueur.
 * L'expéditeur vient du serveur (2e argument), pas du message : un joueur ne
 * peut donc pas se faire passer pour un autre depuis la console.
 */
export async function onSocket(payload, senderId) {
  if (!["setExpression", "setVariant"].includes(payload?.action)) return;
  if (!game.users.activeGM?.isSelf) return;
  const user = game.users.get(senderId);
  const tileDoc = game.scenes.get(payload.sceneId)?.tiles.get(payload.tileId);
  if (!user || !tileDoc) return;
  if (payload.action === "setExpression" && canChangeExpression(user, tileDoc)) {
    await applyExpression(tileDoc, payload.expression);
  } else if (payload.action === "setVariant" && canChangeVariant(user, tileDoc)) {
    await applyVariant(tileDoc, payload.variant);
  }
}

/* -------------------------------------------- */
/*  Petit fondu au changement d'expression      */
/* -------------------------------------------- */

export function onUpdateTile(tileDoc, changes) {
  if (!isTheaterTile(tileDoc) || !foundry.utils.hasProperty(changes, "texture.src")) return;
  // On laisse la tuile recharger sa texture, puis on fait remonter l'opacité.
  setTimeout(() => {
    const mesh = tileDoc.object?.mesh;
    if (!mesh) return;
    const target = mesh.alpha || 1;
    const start = performance.now();
    const duration = 280;
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      if (!mesh.destroyed) mesh.alpha = target * (0.25 + 0.75 * t);
      if (t < 1 && !mesh.destroyed) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, 30);
}
