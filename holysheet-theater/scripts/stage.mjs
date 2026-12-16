/**
 * HolySheet Theater — personnages posés sur la carte.
 *
 * Décision du 15 déc. 2026 : les personnages sont POSÉS SUR LA CARTE (ils
 * bougent et zooment avec elle). On s'appuie donc sur les TUILES natives de
 * Foundry : déplacement, redimensionnement et sauvegarde par scène sont gérés
 * par le cœur, et les joueurs ne peuvent pas déplacer une tuile. Une tuile du
 * module est reconnue à son flag `flags.holysheet-theater.actorId`.
 *
 * Changer d'expression = changer l'image de la tuile. Un joueur n'a pas le
 * droit de modifier une tuile : il passe par le MJ actif via socket.
 */

import { MODULE_ID, SOCKET, EXPRESSIONS, localize, format } from "./constants.mjs";
import { imageFor } from "./sets.mjs";

/* -------------------------------------------- */
/*  Lecture                                     */
/* -------------------------------------------- */

export function isTheaterTile(tileDoc) {
  return Boolean(tileDoc?.getFlag?.(MODULE_ID, "actorId"));
}

export function tileActor(tileDoc) {
  return game.actors.get(tileDoc?.getFlag?.(MODULE_ID, "actorId")) ?? null;
}

export function tileName(tileDoc) {
  return tileActor(tileDoc)?.name ?? tileDoc?.getFlag?.(MODULE_ID, "name") ?? "";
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
  if (!isTheaterTile(tileDoc)) return false;
  if (user.isGM) return true;
  const actor = tileActor(tileDoc);
  return Boolean(actor?.testUserPermission(user, "OWNER"));
}

/* -------------------------------------------- */
/*  Pose d'un personnage (MJ)                   */
/* -------------------------------------------- */

const loadTex = (src) => (foundry.canvas?.loadTexture ?? globalThis.loadTexture)(src);

/** Taille par défaut d'un personnage : hauteur réglée en cases, largeur selon l'image. */
async function portraitSize(src) {
  const tex = await loadTex(src).catch(() => null);
  const ratio = tex?.width && tex?.height ? tex.width / tex.height : 0.75;
  const height = Math.max(1, Number(game.settings.get(MODULE_ID, "portraitHeight")) || 4) * canvas.dimensions.size;
  return { width: Math.round(height * ratio), height: Math.round(height) };
}

function topSort() {
  // Au-dessus des autres tuiles existantes, pour ne pas être caché par un décor.
  return Math.max(0, ...canvas.tiles.placeables.map((t) => t.document.sort ?? 0));
}

function tileData(actor, src, size, center, sort) {
  return {
    // Ancre au centre (défaut v14) : x/y = centre du personnage.
    texture: { src, anchorX: 0.5, anchorY: 0.5 },
    x: Math.round(center.x),
    y: Math.round(center.y),
    width: size.width,
    height: size.height,
    sort,
    flags: { [MODULE_ID]: { actorId: actor.id, name: actor.name, expression: "neutral" } }
  };
}

/** Crée la tuile d'un acteur, centrée sur le point de dépôt, en expression Neutre. */
export async function placeActor(actorId, point) {
  if (!game.user.isGM || !canvas.scene) return null;
  const actor = game.actors.get(actorId);
  const src = imageFor(actor, "neutral");
  if (!actor || !src) return null;

  const size = await portraitSize(src);
  const [tile] = await canvas.scene.createEmbeddedDocuments("Tile", [tileData(actor, src, size, point, topSort() + 1)]);
  ui.notifications.info(format("HST.Notify.Placed", { name: actor.name }));
  return tile;
}

/**
 * Pose toute une troupe d'un geste : les membres côte à côte, la rangée centrée
 * sur le point de dépôt, en une seule création (une seule mise à jour réseau).
 * Foundry ramène une tuile dans les limites de la scène : on décale donc la
 * rangée entière si elle déborde, sinon les membres du bord s'empileraient.
 */
export async function placeTroupe(actorIds, point, troupeName) {
  if (!game.user.isGM || !canvas.scene) return [];
  const members = [];
  for (const id of actorIds) {
    const actor = game.actors.get(id);
    const src = imageFor(actor, "neutral");
    if (actor && src) members.push({ actor, src, size: await portraitSize(src) });
  }
  if (!members.length) return [];

  const gap = Math.round(canvas.dimensions.size * 0.25);
  const total = members.reduce((sum, m) => sum + m.size.width, 0) + gap * (members.length - 1);
  const { width: sceneW, height: sceneH } = canvas.dimensions;
  let left = point.x - total / 2;
  left = Math.min(Math.max(0, left), Math.max(0, sceneW - total));
  const tallest = Math.max(...members.map((m) => m.size.height));
  const y = Math.min(Math.max(tallest / 2, point.y), sceneH - tallest / 2);

  let sort = topSort();
  const data = members.map((m) => {
    const center = { x: left + m.size.width / 2, y };
    left += m.size.width + gap;
    return tileData(m.actor, m.src, m.size, center, ++sort);
  });
  const tiles = await canvas.scene.createEmbeddedDocuments("Tile", data);
  ui.notifications.info(format("HST.Notify.TroupePlaced", { name: troupeName, count: tiles.length }));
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
  if (payload?.action !== "setExpression") return;
  if (!game.users.activeGM?.isSelf) return;
  const user = game.users.get(senderId);
  const tileDoc = game.scenes.get(payload.sceneId)?.tiles.get(payload.tileId);
  if (!user || !tileDoc || !canChangeExpression(user, tileDoc)) return;
  await applyExpression(tileDoc, payload.expression);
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
