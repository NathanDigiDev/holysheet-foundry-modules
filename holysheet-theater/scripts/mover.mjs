/**
 * HolySheet Theater — catégorie « Théâtre » (barre de gauche, MJ) : mode
 * déplacement / redimensionnement des personnages.
 *
 * Retour utilisateur du 15 déc. : passer par l'outil Tuiles natif n'est pas
 * pratique. On ajoute donc notre propre mode, qui ne touche QUE les personnages
 * du module (les décors en tuiles restent tranquilles) :
 * - glisser un personnage le déplace ;
 * - la poignée en bas à droite le redimensionne en gardant ses proportions.
 * Pendant le geste, on montre un « fantôme » (cadre + image) et on n'écrit sur
 * la tuile qu'au relâchement : une seule mise à jour réseau par geste.
 *
 * Comme pour la roue, les écouteurs sont en phase de CAPTURE sur `window`,
 * avant PIXI, et seulement si le clic tombe sur un personnage.
 */

import { THEATER_CONTROL } from "./constants.mjs";
import { theaterTileAt, isBoard } from "./interaction.mjs";
import { TAB_NAME } from "./theater-tab.mjs";
import { tileRect } from "./stage.mjs";

const MIN_SIZE = 24;            // px de scène : en dessous, le personnage devient insaisissable

let selected = null;            // TileDocument sélectionné
let frame = null;               // cadre HTML (fantôme + poignée)
let drag = null;                // geste en cours

export function isMoveMode() {
  return Boolean(game.user?.isGM && ui.controls?.control?.name === THEATER_CONTROL);
}

/* -------------------------------------------- */
/*  Cadre                                       */
/* -------------------------------------------- */

function ensureFrame() {
  if (frame?.isConnected) return frame;
  frame = document.createElement("div");
  frame.className = "holysheet hs-theme-lueur hst-frame";
  frame.hidden = true;
  frame.innerHTML = `<img class="hst-frame__ghost" alt="" draggable="false"><div class="hst-frame__handle"></div>`;
  frame.querySelector(".hst-frame__handle").addEventListener("pointerdown", onHandleDown);
  document.body.append(frame);
  return frame;
}

/** `rect` est en coordonnées de scène, coin haut-gauche (left/top), voir tileRect. */
function placeFrame(rect) {
  if (!selected) return hideFrame();
  const el = ensureFrame();
  const r = rect ?? tileRect(selected);
  const topLeft = canvas.clientCoordinatesFromCanvas({ x: r.left, y: r.top });
  const scale = canvas.stage.scale.x;
  el.style.left = `${topLeft.x}px`;
  el.style.top = `${topLeft.y}px`;
  el.style.width = `${r.width * scale}px`;
  el.style.height = `${r.height * scale}px`;
  el.classList.toggle("is-dragging", Boolean(drag));
  el.hidden = false;
}

function hideFrame() {
  if (frame) frame.hidden = true;
}

function select(tileDoc) {
  selected = tileDoc;
  const ghost = ensureFrame().querySelector(".hst-frame__ghost");
  ghost.src = tileDoc.texture?.src ?? "";
  placeFrame();
}

function deselect() {
  selected = null;
  drag = null;
  hideFrame();
}

/* -------------------------------------------- */
/*  Gestes                                      */
/* -------------------------------------------- */

const canvasPoint = (event) => canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });

function startDrag(mode, event) {
  const orig = tileRect(selected);
  drag = { mode, start: canvasPoint(event), orig, rect: { ...orig } };
  placeFrame(drag.rect);
}

function onPointerDown(event) {
  if (event.button !== 0 || !isMoveMode() || !isBoard(event)) return;
  const tile = theaterTileAt(event.clientX, event.clientY);
  if (!tile) return deselect();                       // clic dans le vide : on laisse Foundry faire
  event.preventDefault();
  event.stopImmediatePropagation();
  select(tile.document);
  startDrag("move", event);
}

function onHandleDown(event) {
  if (event.button !== 0 || !selected) return;
  event.preventDefault();
  event.stopPropagation();
  startDrag("resize", event);
}

function onPointerMove(event) {
  if (!drag) return;
  const pt = canvasPoint(event);
  const dx = pt.x - drag.start.x;
  const dy = pt.y - drag.start.y;
  const o = drag.orig;
  if (drag.mode === "move") {
    drag.rect = { ...o, left: o.left + dx, top: o.top + dy };
  } else {
    // Proportions conservées, coin haut-gauche fixe : on suit le plus grand des deux déplacements.
    const ratio = o.height / o.width;
    const grow = Math.max(dx, dy / ratio);
    const width = Math.max(MIN_SIZE, o.width + grow);
    drag.rect = { ...o, width, height: width * ratio };
  }
  placeFrame(drag.rect);
}

async function onPointerUp() {
  if (!drag) return;
  const { rect, orig } = drag;
  drag = null;
  placeFrame();
  const changed = ["left", "top", "width", "height"].some((k) => Math.round(rect[k]) !== Math.round(orig[k]));
  if (!changed || !selected) return;
  // Retour au point d'ancrage (x/y = ancre, pas le coin).
  await selected.update({
    x: Math.round(rect.left + rect.width * orig.ax),
    y: Math.round(rect.top + rect.height * orig.ay),
    width: Math.round(rect.width),
    height: Math.round(rect.height)
  });
}

function onKeyDown(event) {
  if (event.key === "Escape" && selected && isMoveMode()) deselect();
}

/* -------------------------------------------- */
/*  Barre de gauche                             */
/* -------------------------------------------- */

export function onGetTheaterControls(controls) {
  if (!game.user.isGM) return;
  controls[THEATER_CONTROL] = {
    name: THEATER_CONTROL,
    title: "HST.Theater.Title",
    icon: "fa-solid fa-masks-theater",
    layer: "controls",
    visible: true,
    order: 94,
    activeTool: "hst-move",
    tools: {
      "hst-move": {
        name: "hst-move",
        title: "HST.Theater.Move",
        icon: "fa-solid fa-up-down-left-right",
        order: 0,
        onChange: () => null
      },
      "hst-open-tab": {
        name: "hst-open-tab",
        title: "HST.Theater.OpenTab",
        icon: "fa-solid fa-users-rectangle",
        order: 1,
        button: true,
        // activate() ouvre aussi la sidebar si elle est repliée (changeTab non).
        onChange: () => ui[TAB_NAME]?.activate?.()
      }
    }
  };
}

/* -------------------------------------------- */
/*  Installation                                */
/* -------------------------------------------- */

let installed = false;

export function setupMover() {
  if (installed || !game.user.isGM) return;
  installed = true;
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp, true);
  window.addEventListener("keydown", onKeyDown);
  Hooks.on("canvasPan", () => { if (selected) placeFrame(drag?.rect); });
  Hooks.on("canvasTearDown", deselect);
  Hooks.on("renderSceneControls", () => { if (!isMoveMode()) deselect(); });
  Hooks.on("updateTile", (doc) => {
    if (doc !== selected || drag) return;
    ensureFrame().querySelector(".hst-frame__ghost").src = doc.texture?.src ?? "";
    placeFrame();
  });
  Hooks.on("deleteTile", (doc) => { if (doc === selected) deselect(); });
}

