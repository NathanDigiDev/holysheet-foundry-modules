/**
 * Éléments posés à même l'écran (pas des fenêtres) :
 * - le bouton flottant qui ouvre le journal, déplaçable n'importe où ;
 * - le tracker des quêtes suivies, en haut à gauche, à droite des boutons
 *   natifs de Foundry, translucide hors survol.
 */
import { KIND, MODULE_ID, clampPosition, progress } from "./model.mjs";
import { getData, getFollowed, setTask } from "./store.mjs";
import { localize } from "./settings.mjs";
import { toggleJournal } from "./journal-app.mjs";

const BUTTON_ID = "pj-floating-button";
const TRACKER_ID = "pj-tracker";
const DRAG_THRESHOLD = 4;
const GAP = 10;

/** Conteneur de l'interface de Foundry (au-dessus du canvas, sous les fenêtres). */
function uiLayer() {
  return document.getElementById("interface") ?? document.body;
}

/** Bord droit et haut des boutons natifs (contrôles de scène). */
function controlsAnchor() {
  const controls = document.getElementById("scene-controls");
  const rect = controls?.getBoundingClientRect();
  if (!rect || !rect.width) return { left: 70, top: GAP };
  return { left: Math.round(rect.right + GAP), top: Math.round(Math.max(rect.top, GAP)) };
}

/* ---- Bouton flottant ----------------------------------------------------- */

export function mountButton() {
  if (document.getElementById(BUTTON_ID)) return;
  const button = document.createElement("button");
  button.id = BUTTON_ID;
  button.type = "button";
  button.className = "holysheet hs-theme-lueur";
  button.dataset.tooltip = localize("Button.Tooltip");
  button.setAttribute("aria-label", localize("Button.Tooltip"));
  button.innerHTML = `<i class="fa-solid fa-book-journal-whills" inert></i>`;
  uiLayer().appendChild(button);
  placeButton(button);

  // Un appui sans déplacement = clic (ouvre/ferme) ; au-delà du seuil = glisser.
  let start = null;
  button.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    const rect = button.getBoundingClientRect();
    start = { x: ev.clientX, y: ev.clientY, left: rect.left, top: rect.top, moved: false };
    button.setPointerCapture(ev.pointerId);
  });
  button.addEventListener("pointermove", ev => {
    if (!start) return;
    const dx = ev.clientX - start.x;
    const dy = ev.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    start.moved = true;
    button.classList.add("dragging");
    const pos = clampPosition({ left: start.left + dx, top: start.top + dy }, button.getBoundingClientRect(), viewport());
    button.style.left = `${pos.left}px`;
    button.style.top = `${pos.top}px`;
  });
  button.addEventListener("pointerup", ev => {
    if (!start) return;
    const moved = start.moved;
    start = null;
    button.releasePointerCapture(ev.pointerId);
    button.classList.remove("dragging");
    if (moved) {
      game.settings.set(MODULE_ID, "buttonPosition", {
        left: Number.parseInt(button.style.left, 10),
        top: Number.parseInt(button.style.top, 10)
      });
    } else toggleJournal();
  });
  // Le clavier ouvre aussi le journal (pointerup ne suffit pas pour Entrée/Espace).
  button.addEventListener("keydown", ev => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      toggleJournal();
    }
  });
}

function viewport() {
  return { width: window.innerWidth, height: window.innerHeight };
}

function placeButton(button = document.getElementById(BUTTON_ID)) {
  if (!button) return;
  const saved = game.settings.get(MODULE_ID, "buttonPosition");
  let pos = saved && Number.isFinite(saved.left) ? saved : null;
  if (!pos) {
    // Par défaut : juste à droite des boutons natifs, au-dessus du tracker.
    const anchor = controlsAnchor();
    pos = { left: anchor.left, top: anchor.top };
  }
  pos = clampPosition(pos, button.getBoundingClientRect(), viewport());
  button.style.left = `${pos.left}px`;
  button.style.top = `${pos.top}px`;
}

/* ---- Tracker ------------------------------------------------------------- */

export async function renderTracker() {
  let tracker = document.getElementById(TRACKER_ID);
  if (!game.settings.get(MODULE_ID, "showTracker")) {
    tracker?.remove();
    return;
  }

  const followedIds = getFollowed();
  const quests = [];
  for (const id of followedIds) {
    const doc = game.journal.get(id);
    const data = getData(doc);
    if (!data || data.kind !== KIND.QUEST) continue;
    if (!game.user.isGM && !doc.testUserPermission(game.user, "OBSERVER")) continue;
    if (data.status === "done" || data.status === "failed") continue;
    const p = progress(data.tasks);
    quests.push({
      id: doc.id,
      name: doc.name,
      canEdit: doc.isOwner,
      progress: p.total ? `${p.done}/${p.total}` : "",
      tasks: data.tasks.map(t => ({ id: t.id, text: t.text, done: t.done }))
    });
  }

  const collapsed = game.settings.get(MODULE_ID, "trackerCollapsed");
  const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/tracker.hbs`, {
    quests,
    collapsed,
    count: quests.length
  });

  if (!tracker) {
    tracker = document.createElement("section");
    tracker.id = TRACKER_ID;
    tracker.className = "holysheet hs-theme-lueur";
    uiLayer().appendChild(tracker);
    tracker.addEventListener("click", onTrackerClick);
    tracker.addEventListener("change", onTrackerChange);
  }
  tracker.classList.toggle("collapsed", collapsed);
  tracker.classList.toggle("empty", !quests.length);
  tracker.innerHTML = html;
  placeTracker(tracker);
}

function placeTracker(tracker = document.getElementById(TRACKER_ID)) {
  if (!tracker) return;
  const anchor = controlsAnchor();
  // Laisse la place au bouton s'il est à sa position par défaut.
  const button = document.getElementById(BUTTON_ID);
  const saved = game.settings.get(MODULE_ID, "buttonPosition");
  const buttonAtDefault = button && !(saved && Number.isFinite(saved.left));
  const top = anchor.top + (buttonAtDefault ? button.offsetHeight + GAP / 2 : 0);
  tracker.style.left = `${anchor.left}px`;
  tracker.style.top = `${top}px`;
}

async function onTrackerClick(event) {
  const target = event.target.closest("[data-pj-tracker]");
  if (!target) return;
  if (target.dataset.pjTracker === "collapse") {
    const value = !game.settings.get(MODULE_ID, "trackerCollapsed");
    await game.settings.set(MODULE_ID, "trackerCollapsed", value);
    renderTracker();
  } else if (target.dataset.pjTracker === "open") {
    toggleJournal();
  }
}

async function onTrackerChange(event) {
  const box = event.target.closest("input[data-task-id]");
  if (!box) return;
  const doc = game.journal.get(box.closest("[data-doc-id]")?.dataset.docId);
  if (doc) await setTask(doc, box.dataset.taskId, { done: box.checked });
}

/** Recalcule les positions (redimensionnement de la fenêtre, contrôles redessinés). */
export function reposition() {
  placeButton();
  placeTracker();
}
