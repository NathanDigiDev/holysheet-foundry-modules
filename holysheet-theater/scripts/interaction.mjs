/**
 * HolySheet Theater — survol (nom) et roue d'expressions.
 *
 * Pourquoi des écouteurs DOM et pas l'interaction PIXI des tuiles : les tuiles
 * ne sont interactives que sur le calque Tuiles, et uniquement pour le MJ. Or
 * les joueurs doivent voir le nom au survol et ouvrir la roue de leur propre
 * personnage depuis le calque Jetons. On fait donc nous-mêmes le test de
 * collision à partir de la position de la souris sur le plateau.
 *
 * Le clic droit est capté en phase de CAPTURE sur `window`, avant PIXI, et
 * seulement s'il tombe sur un personnage du module (et pas sur un jeton) :
 * sinon on laisse Foundry faire comme d'habitude.
 */

import { MODULE_ID, exprLabel, localize } from "./constants.mjs";
import { availableExpressions } from "./sets.mjs";
import {
  isTheaterTile, tileActor, tileName, tileRect, canChangeExpression, requestExpression, removeTile
} from "./stage.mjs";

let nameplate = null;
let wheel = null;
let hovered = null;

/* -------------------------------------------- */
/*  Collision                                   */
/* -------------------------------------------- */

/** Tuile du module sous un point client, de la plus haute à la plus basse. */
export function theaterTileAt(clientX, clientY) {
  if (!canvas?.ready || !canvas.tiles) return null;
  const pt = canvas.canvasCoordinatesFromClient({ x: clientX, y: clientY });
  const tiles = canvas.tiles.placeables
    .filter((t) => isTheaterTile(t.document) && t.visible !== false)
    .filter((t) => game.user.isGM || !t.document.hidden)
    .sort((a, b) => (b.document.elevation - a.document.elevation) || (b.document.sort - a.document.sort));

  for (const tile of tiles) {
    const { left, top, width, height } = tileRect(tile.document);
    if (pt.x < left || pt.x > left + width || pt.y < top || pt.y > top + height) continue;
    // Ignore les zones transparentes de l'image quand le cœur sait le tester.
    const mesh = tile.mesh;
    if (typeof mesh?.containsCanvasPoint === "function" && !mesh.containsCanvasPoint(pt, 0.1)) continue;
    return tile;
  }
  return null;
}

export const isBoard = (event) => event.target === canvas?.app?.view;

/* -------------------------------------------- */
/*  Nom au survol                               */
/* -------------------------------------------- */

function ensureNameplate() {
  if (nameplate?.isConnected) return nameplate;
  nameplate = document.createElement("div");
  nameplate.className = "holysheet hs-theme-lueur hst-nameplate";
  nameplate.hidden = true;
  document.body.append(nameplate);
  return nameplate;
}

function showNameplate(tile) {
  const el = ensureNameplate();
  const doc = tile.document;
  const name = tileName(doc);
  if (!name) return hideNameplate();
  const r = tileRect(doc);
  const pos = canvas.clientCoordinatesFromCanvas({ x: r.left + r.width / 2, y: r.top });
  el.textContent = name;
  el.style.left = `${pos.x}px`;
  el.style.top = `${pos.y}px`;
  el.hidden = false;
}

function hideNameplate() {
  hovered = null;
  if (nameplate) nameplate.hidden = true;
}

function onPointerMove(event) {
  if (wheel) return;
  if (!isBoard(event)) return hideNameplate();       // souris sortie du plateau (fenêtre, sidebar…)
  const tile = theaterTileAt(event.clientX, event.clientY);
  if (!tile) return hideNameplate();
  hovered = tile;
  showNameplate(tile);
}

/* -------------------------------------------- */
/*  Roue d'expressions                          */
/* -------------------------------------------- */

function closeWheel() {
  wheel?.remove();
  wheel = null;
  document.removeEventListener("pointerdown", onOutsidePointer, true);
  document.removeEventListener("keydown", onKey, true);
}

function onOutsidePointer(event) {
  if (wheel && !wheel.contains(event.target)) closeWheel();
}

function onKey(event) {
  if (event.key === "Escape") { event.stopPropagation(); closeWheel(); }
}

function openWheel(tile, clientX, clientY) {
  closeWheel();
  hideNameplate();
  const doc = tile.document;
  const actor = tileActor(doc);
  const current = doc.getFlag(MODULE_ID, "expression") ?? "neutral";
  const exprs = availableExpressions(actor);

  wheel = document.createElement("div");
  wheel.className = "holysheet hs-theme-lueur hst-wheel";
  wheel.style.left = `${clientX}px`;
  wheel.style.top = `${clientY}px`;

  const title = document.createElement("div");
  title.className = "hst-wheel__title";
  title.textContent = tileName(doc);
  wheel.append(title);

  // Les expressions sont réparties sur le cercle, Neutre en haut.
  const radius = 78;
  exprs.forEach((expr, i) => {
    const angle = (-90 + (360 / exprs.length) * i) * (Math.PI / 180);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hst-wheel__item";
    if (expr.id === current) btn.classList.add("is-active");
    btn.style.setProperty("--dx", `${Math.round(Math.cos(angle) * radius)}px`);
    btn.style.setProperty("--dy", `${Math.round(Math.sin(angle) * radius)}px`);
    btn.dataset.tooltip = exprLabel(expr.id);
    btn.setAttribute("aria-label", exprLabel(expr.id));
    btn.innerHTML = `<i class="fa-solid ${expr.icon}"></i>`;
    btn.addEventListener("click", () => {
      closeWheel();
      requestExpression(doc, expr.id);
    });
    wheel.append(btn);
  });

  // Centre : retirer (MJ) ou fermer (joueur).
  const center = document.createElement("button");
  center.type = "button";
  center.className = "hst-wheel__center";
  if (game.user.isGM) {
    center.classList.add("is-danger");
    center.dataset.tooltip = localize("HST.Wheel.Remove");
    center.innerHTML = `<i class="fa-solid fa-trash"></i>`;
    center.addEventListener("click", () => { closeWheel(); removeTile(doc); });
  } else {
    center.dataset.tooltip = localize("HST.Wheel.Close");
    center.innerHTML = `<i class="fa-solid fa-xmark"></i>`;
    center.addEventListener("click", closeWheel);
  }
  wheel.append(center);

  document.body.append(wheel);
  document.addEventListener("pointerdown", onOutsidePointer, true);
  document.addEventListener("keydown", onKey, true);
}

/** Clic droit sur le plateau : roue si on vise un personnage qu'on a le droit de changer. */
function onPointerDown(event) {
  if (event.button !== 2 || !isBoard(event)) return;
  if (canvas.tokens?.hover) return;                 // un jeton sous la souris garde la priorité
  const tile = theaterTileAt(event.clientX, event.clientY);
  if (!tile || !canChangeExpression(game.user, tile.document)) return;
  event.preventDefault();
  event.stopImmediatePropagation();                 // PIXI ne voit pas ce clic (pas de HUD de tuile)
  openWheel(tile, event.clientX, event.clientY);
}

/* -------------------------------------------- */
/*  Installation                                */
/* -------------------------------------------- */

let installed = false;

export function setupInteraction() {
  if (installed) return;
  installed = true;
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, true);
  // Le plateau bouge : on masque le nom et la roue plutôt que de les laisser flotter.
  Hooks.on("canvasPan", () => { hideNameplate(); closeWheel(); });
  Hooks.on("canvasTearDown", () => { hideNameplate(); closeWheel(); });
  Hooks.on("deleteTile", (doc) => { if (hovered?.document === doc) hideNameplate(); });
}
