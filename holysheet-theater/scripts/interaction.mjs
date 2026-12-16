/**
 * HolySheet Theater — survol (nom), roue d'expressions, menu des variantes
 * d'un élément et menu d'ordre d'affichage (mode édition).
 *
 * Pourquoi des écouteurs DOM et pas l'interaction PIXI des tuiles : les tuiles
 * ne sont interactives que sur le calque Tuiles, et uniquement pour le MJ. Or
 * les joueurs doivent voir le nom au survol et ouvrir la roue de leur propre
 * personnage depuis le calque Jetons. On fait donc nous-mêmes le test de
 * collision à partir de la position de la souris sur le plateau.
 *
 * Le clic droit est capté en phase de CAPTURE sur `window`, avant PIXI, et
 * seulement s'il tombe sur une image du module (et pas sur un jeton) :
 * sinon on laisse Foundry faire comme d'habitude.
 *
 * Clic droit, selon le contexte (demande du 16 déc.) :
 * - MJ en mode édition Théâtre → menu d'ordre (devant / derrière), JAMAIS la
 *   roue ni les variantes ;
 * - sinon, personnage → roue d'expressions ; élément → liste des variantes.
 */

import { MODULE_ID, exprLabel, localize, isMoveMode } from "./constants.mjs";
import { availableExpressions } from "./sets.mjs";
import { availableVariants } from "./elements.mjs";
import {
  isTheaterTile, isActorTile, isElementTile, tileActor, tileElement, tileName, tileLabel, tileRect,
  canChangeExpression, canChangeVariant, requestExpression, requestVariant, arrangeTile, removeTile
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
  title.textContent = tileLabel(doc);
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

/* -------------------------------------------- */
/*  Menu en liste (variantes, ordre)            */
/* -------------------------------------------- */

/**
 * Petit menu flottant. `items` = [{ label, icon, active, danger, onClick }].
 * La liste défile au-delà d'une certaine hauteur (beaucoup de variantes).
 * Il partage la variable `wheel` : un seul menu ouvert à la fois, mêmes
 * règles de fermeture (clic à côté, Échap, déplacement de la carte).
 */
function openMenu(title, items, clientX, clientY) {
  closeWheel();
  hideNameplate();
  wheel = document.createElement("div");
  wheel.className = "holysheet hs-theme-lueur hst-menu";

  const head = document.createElement("div");
  head.className = "hst-menu__title";
  head.textContent = title;
  wheel.append(head);

  const list = document.createElement("div");
  list.className = "hst-menu__list";
  for (const item of items) {
    if (item.separator) {
      const hr = document.createElement("hr");
      hr.className = "hst-menu__sep";
      list.append(hr);
      continue;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hst-menu__item";
    if (item.active) btn.classList.add("is-active");
    if (item.danger) btn.classList.add("is-danger");
    if (item.img) {
      const img = document.createElement("img");
      img.src = item.img;
      img.alt = "";
      btn.append(img);
    } else {
      btn.innerHTML = `<i class="fa-solid ${item.icon ?? "fa-circle"}"></i>`;
    }
    const label = document.createElement("span");
    label.textContent = item.label;
    btn.append(label);
    btn.addEventListener("click", () => { closeWheel(); item.onClick(); });
    list.append(btn);
  }
  wheel.append(list);
  document.body.append(wheel);

  // Reste dans la fenêtre : on le décale vers le haut / la gauche s'il déborde.
  const rect = wheel.getBoundingClientRect();
  const x = Math.min(clientX, window.innerWidth - rect.width - 8);
  const y = Math.min(clientY, window.innerHeight - rect.height - 8);
  wheel.style.left = `${Math.max(8, x)}px`;
  wheel.style.top = `${Math.max(8, y)}px`;

  document.addEventListener("pointerdown", onOutsidePointer, true);
  document.addEventListener("keydown", onKey, true);
}

/** Variantes d'un élément (MJ ou joueur autorisé). */
function openVariantMenu(tile, clientX, clientY) {
  const doc = tile.document;
  const element = tileElement(doc);
  const current = doc.getFlag(MODULE_ID, "variant");
  const items = availableVariants(element).map((v) => ({
    label: v.name,
    img: v.src,
    active: v.id === current,
    onClick: () => requestVariant(doc, v.id)
  }));
  if (game.user.isGM) {
    items.push({ separator: true });
    items.push({ label: localize("HST.Wheel.Remove"), icon: "fa-trash", danger: true, onClick: () => removeTile(doc) });
  }
  openMenu(tileLabel(doc), items, clientX, clientY);
}

/** Ordre d'affichage : seulement pour le MJ, en mode édition Théâtre. */
function openOrderMenu(tile, clientX, clientY) {
  const doc = tile.document;
  const entry = (mode, icon) => ({
    label: localize(`HST.Order.${mode}`),
    icon,
    onClick: () => arrangeTile(doc, mode)
  });
  openMenu(tileLabel(doc), [
    entry("front", "fa-angles-up"),
    entry("forward", "fa-angle-up"),
    entry("backward", "fa-angle-down"),
    entry("back", "fa-angles-down"),
    { separator: true },
    { label: localize("HST.Wheel.Remove"), icon: "fa-trash", danger: true, onClick: () => removeTile(doc) }
  ], clientX, clientY);
}

/** Clic droit sur le plateau : menu adapté si on vise une image du module qu'on a le droit de changer. */
function onPointerDown(event) {
  if (event.button !== 2 || !isBoard(event)) return;
  if (canvas.tokens?.hover) return;                 // un jeton sous la souris garde la priorité
  const tile = theaterTileAt(event.clientX, event.clientY);
  if (!tile) return;
  const doc = tile.document;

  let open = null;
  if (isMoveMode()) open = openOrderMenu;
  else if (isActorTile(doc) && canChangeExpression(game.user, doc)) open = openWheel;
  else if (isElementTile(doc) && canChangeVariant(game.user, doc)) open = openVariantMenu;
  if (!open) return;

  event.preventDefault();
  event.stopImmediatePropagation();                 // PIXI ne voit pas ce clic (pas de HUD de tuile)
  open(tile, event.clientX, event.clientY);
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
