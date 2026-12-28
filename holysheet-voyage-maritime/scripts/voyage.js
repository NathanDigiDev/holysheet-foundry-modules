/**
 * HolySheet Voyage maritime — outil de scène.
 *
 * La carte hexagonale est une scène Foundry classique. Le module n'ajoute que :
 *  - le tour de rôle : chaque joueur lance 1D6, le MJ déverrouille entre deux lancers ;
 *  - le blocage des tokens : un joueur ne peut déplacer un token de la scène que
 *    pendant SON déplacement (le MJ reste libre) ;
 *  - le D100 caché après « Valider » : 1-10 rejoue, 11-90 Événement, 91-100 Danger ;
 *  - les pioches infinies (sans remise jusqu'à épuisement, puis remélange) ;
 *  - le sens du vent (Vent violent, Courant traître, Rafale furieuse, Grosse tempête) ;
 *  - la carte retournée chez tout le monde et la barre de vie de la coque (réglée par le MJ).
 * Tout le reste (distances, terre, effets) se joue en RP entre les joueurs et le MJ.
 *
 * État : flag `voyage` de la scène, écrit UNIQUEMENT par le MJ actif. Les joueurs
 * envoient leurs intentions par socket (`voy-*`), le MJ les applique.
 */

import { VOYAGE_CARDS, VOYAGE_BACKS, fullDeck } from "./cards.js";

export const MODULE_ID = "holysheet-voyage-maritime";
export const SOCKET = `module.${MODULE_ID}`;
/** Coche « Voyage maritime » de la configuration de la scène. */
const FLAG_ON = "enabled";
/** État de la partie (conservé quand on décoche, pour reprendre plus tard). */
const FLAG = "state";
const HULL_DEFAULT = 20;

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (k) => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);

let hud = null;

/* -------------------------------------------- */
/*  État                                        */
/* -------------------------------------------- */

/** État du voyage sur une scène (null si l'outil n'y est pas actif). */
export function voyageState(scene = canvas?.scene) {
  if (!scene?.getFlag?.(MODULE_ID, FLAG_ON)) return null;
  const s = scene.getFlag(MODULE_ID, FLAG);
  return s?.order ? s : null;
}

/** (MJ actif) La scène est cochée mais n'a pas encore d'état : on le crée. */
async function ensureState(scene = canvas?.scene) {
  if (!isActiveGM() || !scene?.getFlag(MODULE_ID, FLAG_ON)) return;
  if (scene.getFlag(MODULE_ID, FLAG)?.order) return;
  await save(scene, newState());
}

function newState() {
  return {
    hull: HULL_DEFAULT, hullMax: HULL_DEFAULT,
    order: crewIds(),
    current: 0,
    phase: "locked",        // locked → roll → move → (D100) → locked | roll
    roll: null,             // résultat du dernier D6
    dice: 1,                // nombre de D6 du prochain lancer
    reason: null,           // pourquoi ce joueur relance : perfect | bonus | wind
    dir: randomDir(),       // sens du vent (0-5), affiché seulement quand il est imposé
    wind: null,             // vent imposé : { storm: bool, left: n }
    decks: { event: [], danger: [] }
  };
}

/** Équipage : joueurs (non MJ) connectés, dans l'ordre de la liste des utilisateurs. */
function crewIds() {
  return game.users.filter((u) => !u.isGM && u.active).map((u) => u.id);
}

const isActiveGM = () => game.user.isGM && game.users.activeGM?.id === game.user.id;
const currentId = (s) => s?.order?.[s.current] ?? null;

async function save(scene, state) {
  // Toutes les clés de l'état sont toujours présentes (wind vaut null plutôt
  // que d'être retiré) : la fusion de setFlag remplace donc bien chaque valeur.
  await scene.setFlag(MODULE_ID, FLAG, state);
}

/* -------------------------------------------- */
/*  Initialisation                              */
/* -------------------------------------------- */

export function registerVoyageHooks() {
  // Disposition propre à ce navigateur : { compass: {x, y}, compassOn }
  game.settings.register(MODULE_ID, "layout", { scope: "client", config: false, type: Object, default: {} });
  window.addEventListener("resize", () => place(compassEl(), "compass"));

  // Coche « Voyage maritime » dans la configuration de la scène (onglet Basiques).
  Hooks.on("renderSceneConfig", (app, element) => injectSceneToggle(app, element));

  // Blocage du déplacement des tokens pour les joueurs hors de leur tour.
  const guard = (doc, changes) => {
    if (game.user.isGM) return true;
    const state = voyageState(doc.parent);
    if (!state) return true;
    if (changes && !("x" in changes) && !("y" in changes)) return true;
    if (state.phase === "move" && currentId(state) === game.user.id) return true;
    // preMoveToken puis preUpdateToken peuvent tous deux refuser : un seul avertissement.
    if (Date.now() - (guard.warned ?? 0) > 1500) { guard.warned = Date.now(); ui.notifications?.warn(L("HSVOY.Locked")); }
    return false;
  };
  Hooks.on("preUpdateToken", (doc, changes) => guard(doc, changes));
  Hooks.on("preMoveToken", (doc) => guard(doc, null));

  Hooks.on("canvasReady", async () => { await ensureState(); refreshHud(); });
  Hooks.once("ready", async () => { await ensureState(); refreshHud(); });
  Hooks.on("updateScene", (scene, changes) => {
    if (scene.id !== canvas?.scene?.id) return;
    if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) && !foundry.utils.hasProperty(changes, `flags.-=${MODULE_ID}`)) return;
    ensureState(scene);
    refreshHud();
  });
  // Un joueur qui arrive : le MJ peut l'ajouter via « Actualiser l'équipage ».
  Hooks.on("userConnected", () => hud?.render());
}

/** Aiguillage des messages socket « voy-* » (appelé par main.js). */
export function onVoyageSocket(data) {
  switch (data.action) {
    case "voy-roll":     return gmReceive(data, "roll");
    case "voy-validate": return gmReceive(data, "validate");
    case "voy-card":     return showCard(data);
    case "voy-banner":   return showBanner(data);
  }
}

/* -------------------------------------------- */
/*  Actions du MJ                               */
/* -------------------------------------------- */

/**
 * Ajoute la coche « Voyage maritime » à la configuration de la scène. Le champ
 * porte le nom du flag : il est enregistré avec la scène, sans code d'envoi.
 * Certains rendus ne redessinent qu'une partie de la fenêtre : on vérifie
 * qu'elle n'y est pas déjà.
 */
function injectSceneToggle(app, element) {
  const root = element instanceof HTMLElement ? element : element?.[0];
  const scene = app.document ?? app.object;
  if (!root || !scene || root.querySelector(".hsvoy-scene-toggle")) return;
  // « .tab » : le bouton d'onglet porte le même data-tab que son contenu.
  const tab = root.querySelector('.tab[data-tab="basics"]') ?? root.querySelector("form") ?? root;
  const name = `flags.${MODULE_ID}.${FLAG_ON}`;
  const group = document.createElement("div");
  group.className = "form-group hsvoy-scene-toggle";
  group.innerHTML = `
    <label for="${app.id}-hsvoy">${L("HSVOY.SceneToggle")}</label>
    <div class="form-fields">
      <input type="checkbox" id="${app.id}-hsvoy" name="${name}" ${scene.getFlag(MODULE_ID, FLAG_ON) ? "checked" : ""} />
    </div>
    <p class="hint">${L("HSVOY.SceneToggleHint")}</p>`;
  const fieldset = tab.querySelector("fieldset");
  (fieldset ?? tab).append(group);
}

/** (MJ) Nouveau voyage sur la scène affichée : PV, pioches, tour et vent remis à zéro. */
export async function resetVoyage(scene = canvas?.scene) {
  if (!game.user.isGM || !scene?.getFlag(MODULE_ID, FLAG_ON)) return;
  await save(scene, newState());
  ui.notifications?.info(L("HSVOY.ResetDone"));
}

async function gmConfirmReset() {
  const { DialogV2 } = foundry.applications.api;
  const ok = await DialogV2.confirm({
    window: { title: L("HSVOY.Reset") },
    content: `<p>${L("HSVOY.ResetConfirm")}</p>`,
    rejectClose: false
  });
  if (ok) resetVoyage();
}

async function gmUpdate(mutator) {
  const scene = canvas?.scene;
  const state = voyageState(scene);
  if (!game.user.isGM || !state) return;
  const next = foundry.utils.deepClone(state);
  const res = await mutator(next);
  if (res === false) return;
  await save(scene, next);
}

/** (MJ) Déverrouille le lancer du joueur courant. */
const gmUnlock = () => gmUpdate((s) => {
  if (!s.order.length) { ui.notifications?.warn(L("HSVOY.NoCrew")); return false; }
  s.phase = "roll"; s.roll = null; s.reason = null;
  s.dice = 1;
});

/** (MJ) Passe au joueur suivant (verrouillé). */
const gmNext = () => gmUpdate((s) => nextPlayer(s));

const gmHull = (delta) => gmUpdate((s) => { s.hull = Math.max(0, Math.min(s.hullMax, s.hull + delta)); });
const gmHullMax = (delta) => gmUpdate((s) => { s.hullMax = Math.max(1, s.hullMax + delta); s.hull = Math.min(s.hull, s.hullMax); });

/** (MJ) Reprend la liste des joueurs connectés (le joueur courant garde la main s'il y est). */
const gmRefreshCrew = () => gmUpdate((s) => {
  const cur = currentId(s);
  s.order = crewIds();
  const i = s.order.indexOf(cur);
  s.current = i >= 0 ? i : 0;
});

/** (MJ) Ordre : remonte un joueur d'un cran. */
const gmMoveUp = (id) => gmUpdate((s) => {
  const i = s.order.indexOf(id);
  if (i <= 0) return false;
  const cur = currentId(s);
  [s.order[i - 1], s.order[i]] = [s.order[i], s.order[i - 1]];
  s.current = s.order.indexOf(cur);
});

/** (MJ) Donne la main à un joueur précis. */
const gmSetCurrent = (id) => gmUpdate((s) => {
  const i = s.order.indexOf(id);
  if (i < 0) return false;
  s.current = i; s.phase = "locked"; s.roll = null; s.reason = null; s.dice = 1;
  if (s.wind && !s.wind.storm) s.wind = null;
});

const gmClearWind = () => gmUpdate((s) => { s.wind = null; });

function nextPlayer(s) {
  s.current = s.order.length ? (s.current + 1) % s.order.length : 0;
  // Tempête : un joueur de moins à passer, et le vent tourne pour le suivant.
  if (s.wind?.storm) {
    s.wind.left -= 1;
    if (s.wind.left <= 0) s.wind = null;
    else turnWind(s);
  } else s.wind = null;
  s.phase = "locked"; s.roll = null; s.reason = null; s.dice = 1;
}

/* -------------------------------------------- */
/*  Lancer, déplacement, validation             */
/* -------------------------------------------- */

/** (Joueur courant ou MJ) Lance le D6. */
async function doRoll() {
  const state = voyageState();
  if (!state || state.phase !== "roll") return;
  const mine = currentId(state) === game.user.id;
  if (!mine && !game.user.isGM) return;
  const user = game.users.get(currentId(state));
  const roll = await new Roll(`${state.dice || 1}d6`).evaluate();
  const flavor = state.wind
    ? F("HSVOY.RollFlavorWind", { name: user?.name ?? "?", dir: dirLabel(windDir(state)) })
    : F("HSVOY.RollFlavor", { name: user?.name ?? "?" });
  await roll.toMessage({ flavor, speaker: ChatMessage.getSpeaker({ user: game.user }) });
  if (game.user.isGM) return applyRoll(roll.total);
  game.socket.emit(SOCKET, { action: "voy-roll", userId: game.user.id, sceneId: canvas.scene.id, total: roll.total });
}

/** (Joueur courant ou MJ) Termine le déplacement. */
function doValidate() {
  const state = voyageState();
  if (!state || state.phase !== "move") return;
  if (game.user.isGM) return applyValidate();
  if (currentId(state) !== game.user.id) return;
  game.socket.emit(SOCKET, { action: "voy-validate", userId: game.user.id, sceneId: canvas.scene.id });
}

function gmReceive(data, kind) {
  if (!isActiveGM()) return;
  const state = voyageState();
  if (!state || data.sceneId !== canvas.scene?.id) return;
  if (typeof data.userId !== "string" || currentId(state) !== data.userId) return;
  if (kind === "roll") {
    const max = 6 * (state.dice || 1);
    const total = Number(data.total);
    if (!Number.isInteger(total) || total < 1 || total > max) return;
    return applyRoll(total);
  }
  return applyValidate();
}

/** (MJ) Enregistre le résultat du dé : le joueur peut déplacer le pion. */
function applyRoll(total) {
  return gmUpdate((s) => {
    if (s.phase !== "roll") return false;
    s.phase = "move";
    s.roll = total;
  });
}

/** (MJ) Fin du déplacement : D100 caché, puis carte ou relance. */
async function applyValidate() {
  const state = voyageState();
  if (!state || state.phase !== "move") return;
  const d100 = (await new Roll("1d100").evaluate()).total;
  let card = null, banner = null;

  await gmUpdate((s) => {
    if (s.phase !== "move") return false;
    // Le vent d'un lancer imposé est consommé ; la tempête, elle, dure jusqu'à
    // ce que chaque joueur ait eu son tour (décompte dans nextPlayer).
    if (s.wind && !s.wind.storm) s.wind = null;
    s.roll = null; s.dice = 1; s.reason = null;

    if (d100 <= 10) {
      banner = "perfect";
      s.phase = "roll"; s.reason = "perfect";
    } else {
      const deck = d100 <= 90 ? "event" : "danger";
      if (!s.decks[deck]?.length) s.decks[deck] = shuffle(fullDeck(deck));
      const id = s.decks[deck].pop();
      card = VOYAGE_CARDS[id];
      applyCardEffect(s, card);
    }
  });

  whisperGM(F("HSVOY.D100", { n: d100 }));
  if (banner) {
    const user = game.users.get(currentId(state));
    ChatMessage.create({ content: `<p class="hsvoy-chat"><i class="fa-solid fa-star"></i> ${F("HSVOY.PerfectChat", { name: user?.name ?? "?" })}</p>` });
    broadcast({ action: "voy-banner", key: "perfect" });
  }
  if (card) {
    ChatMessage.create({
      content: `<div class="hsvoy-chat hsvoy-chat--${card.deck}"><img src="${card.img}" alt="" /><p><strong>${L(`HSVOY.Deck.${card.deck}`)}</strong> : ${foundry.utils.escapeHTML?.(card.name) ?? card.name}</p></div>`
    });
    // Description pour le MJ seul : message privé (relisible après la carte).
    if (card.gm) whisperGM(`<strong>${foundry.utils.escapeHTML?.(card.name) ?? card.name}</strong> : ${foundry.utils.escapeHTML?.(card.gm) ?? card.gm}`);
    broadcast({ action: "voy-card", cardId: card.id });
  }
}

function applyCardEffect(s, card) {
  switch (card?.fx) {
    case "bonus":
      s.phase = "roll"; s.reason = "bonus"; return;
    case "wind":
      // Pendant une tempête, la relance suit le vent de la tempête.
      if (!s.wind?.storm) { turnWind(s); s.wind = { storm: false, left: 1 }; }
      s.phase = "roll"; s.reason = "wind"; s.dice = card.dice || 1; return;
    case "storm":
      // Un tour complet : chaque joueur joue une fois sous la tempête.
      s.wind = null; // une nouvelle tempête remplace la précédente
      nextPlayer(s);
      turnWind(s);
      s.wind = { storm: true, left: Math.max(1, s.order.length) };
      return;
    default:
      return nextPlayer(s);
  }
}

/* -------------------------------------------- */
/*  Outils                                      */
/* -------------------------------------------- */

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const randomDir = () => Math.floor(Math.random() * 6);
/** Sens du vent ; les parties d'avant la 0.2.1 n'avaient que wind.dir. */
const windDir = (s) => s.dir ?? s.wind?.dir ?? 0;
/** Le vent tourne, toujours vers une autre direction. */
const turnWind = (s) => { s.dir = (windDir(s) + 1 + Math.floor(Math.random() * 5)) % 6; };

/**
 * Directions de la grille : hexagones « pointe en haut » (rangées) ou « à plat »
 * (colonnes). Angle en degrés, sens horaire à l'écran, 0 = Est.
 */
function dirInfo(dir) {
  const columns = !!canvas?.grid?.columns;
  const keys = columns ? ["N", "NE", "SE", "S", "SW", "NW"] : ["E", "SE", "SW", "W", "NW", "NE"];
  const angles = columns ? [-90, -30, 30, 90, 150, -150] : [0, 60, 120, 180, -120, -60];
  return { key: keys[dir % 6], angle: angles[dir % 6] };
}
const dirLabel = (dir) => L(`HSVOY.Dir.${dirInfo(dir).key}`);

function whisperGM(text) {
  ChatMessage.create({ content: `<p class="hsvoy-chat">${text}</p>`, whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id) });
}

/** Envoie à tous les clients ET s'applique localement. */
function broadcast(data) {
  const payload = { ...data, sceneId: canvas.scene?.id, fromId: game.user.id };
  game.socket.emit(SOCKET, payload);
  onVoyageSocket(payload);
}

const fromGM = (data) => typeof data.fromId === "string" && !!game.users.get(data.fromId)?.isGM;

/* -------------------------------------------- */
/*  Carte retournée et bandeau                  */
/* -------------------------------------------- */

function showCard(data) {
  if (!fromGM(data) || data.sceneId !== canvas?.scene?.id) return;
  const card = VOYAGE_CARDS[data.cardId];
  if (!card) return;
  const back = VOYAGE_BACKS[card.deck];
  document.querySelector(".hsvoy-reveal")?.remove();
  const el = document.createElement("div");
  el.className = `hsvoy-reveal holysheet hsvoy-reveal--${card.deck}`;
  el.innerHTML = `
    <div class="hsvoy-reveal__deck">${L(`HSVOY.Deck.${card.deck}`)}</div>
    <div class="hsvoy-reveal__card">
      <div class="hsvoy-reveal__inner">
        <div class="hsvoy-reveal__face hsvoy-reveal__face--back"><img src="${back}" alt="" /></div>
        <div class="hsvoy-reveal__face hsvoy-reveal__face--front"><img src="${card.img}" alt="" /></div>
      </div>
    </div>
    <div class="hsvoy-reveal__name">${foundry.utils.escapeHTML?.(card.name) ?? card.name}</div>
    ${game.user.isGM && card.gm ? `<p class="hsvoy-reveal__gm">${foundry.utils.escapeHTML?.(card.gm) ?? card.gm}</p>` : ""}`;
  // Illustration pas encore dessinée : on garde le dos du paquet.
  el.querySelector(".hsvoy-reveal__face--front img").addEventListener("error", (ev) => { ev.currentTarget.src = back; }, { once: true });
  // L'écran reste utilisable : seule la carte capte le clic (pour la fermer).
  el.querySelector(".hsvoy-reveal__card").addEventListener("click", () => el.remove());
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-flipped")));
  // Le MJ garde la carte (et sa description) un peu plus longtemps.
  setTimeout(() => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 600); }, game.user.isGM ? 15000 : 7000);
}

function showBanner(data) {
  if (!fromGM(data) || data.sceneId !== canvas?.scene?.id) return;
  const el = document.createElement("div");
  el.className = "hsvoy-banner holysheet";
  el.innerHTML = `<i class="fa-solid fa-star"></i> ${L("HSVOY.Perfect")}`;
  document.body.append(el);
  setTimeout(() => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 600); }, 3200);
}

/* -------------------------------------------- */
/*  HUD (barre de vie, vent, tour de rôle)    */
/* -------------------------------------------- */

/* Déplacement à la souris de la boussole (la barre, elle, reste en haut au centre). */
let layout = null;
const getLayout = () => (layout ??= { ...game.settings.get(MODULE_ID, "layout") });
const saveLayout = () => game.settings.set(MODULE_ID, "layout", { ...layout });

/** Pose l'élément à sa place mémorisée, sans jamais sortir de l'écran (sans place : celle du CSS). */
function place(el, key) {
  if (!el) return;
  const pos = getLayout()[key];
  const keep = (v, max) => `${Math.max(0, Math.min(v, max))}px`;
  el.style.left = pos ? keep(pos.x, window.innerWidth - el.offsetWidth) : "";
  el.style.top = pos ? keep(pos.y, window.innerHeight - el.offsetHeight) : "";
}

function makeDraggable(el, key) {
  let onGrip = false; // noté à l'appui : la capture du pointeur masque ensuite la vraie cible
  el.addEventListener("pointerdown", (ev) => {
    onGrip = !!ev.target.closest("[data-drag-reset]");
    const onScrollbar = ev.target.clientWidth && ev.offsetX >= ev.target.clientWidth;
    if (ev.button || ev.target.closest("button") || onScrollbar) return;
    const box = el.getBoundingClientRect();
    let moved = false;
    const move = (e) => {
      moved = true;
      getLayout()[key] = { x: box.left + e.clientX - ev.clientX, y: box.top + e.clientY - ev.clientY };
      place(el, key);
    };
    el.setPointerCapture(ev.pointerId);
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", () => {
      el.removeEventListener("pointermove", move);
      if (!moved) return;
      const { left: x, top: y } = el.getBoundingClientRect();
      getLayout()[key] = { x, y };
      saveLayout();
    }, { once: true });
  });
  el.addEventListener("dblclick", () => {
    if (!onGrip) return;
    delete getLayout()[key];
    place(el, key);
    saveLayout();
  });
}

/** Angle à atteindre depuis `from` en tournant au plus court. */
const shortestTurn = (from, angle) => from + ((angle - from) % 360 + 540) % 360 - 180;

const compassEl = () => document.getElementById("hsvm-voyage-compass");

/** Boussole détachée (nord en haut), purement décorative. */
function refreshCompass(state = voyageState()) {
  let el = compassEl();
  if (!state || !getLayout().compassOn) { el?.remove(); return; }
  if (el) return;
  el = document.createElement("div");
  el.id = "hsvm-voyage-compass";
  el.className = "holysheet hs-theme-lueur";
  el.title = L("HSVOY.DragHint");
  el.dataset.dragReset = "";
  el.innerHTML = `<img src="modules/${MODULE_ID}/assets/ui/boussole.webp" alt="${L("HSVOY.Compass")}" draggable="false" />`;
  document.body.append(el);
  makeDraggable(el, "compass");
  place(el, "compass");
}

function toggleCompass() {
  getLayout().compassOn = !getLayout().compassOn;
  saveLayout();
  refreshHud();
}

function refreshHud() {
  const state = voyageState();
  refreshCompass(state);
  if (!state) { hud?.close(); hud = null; return; }
  if (!hud) hud = new VoyageHud();
  hud.render(true);
}

class VoyageHud extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "hsvm-voyage-hud",
    classes: ["holysheet", "hs-theme-lueur", "hsvoy-hud"],
    window: { frame: false, positioned: false },
    actions: {
      roll: () => doRoll(),
      validate: () => doValidate(),
      unlock: () => gmUnlock(),
      next: () => gmNext(),
      hullDown: () => gmHull(-1),
      hullUp: () => gmHull(1),
      hullMaxDown: () => gmHullMax(-1),
      hullMaxUp: () => gmHullMax(1),
      refreshCrew: () => gmRefreshCrew(),
      clearWind: () => gmClearWind(),
      reset: () => gmConfirmReset(),
      moveUp: (ev, el) => gmMoveUp(el.dataset.id),
      setCurrent: (ev, el) => gmSetCurrent(el.dataset.id),
      toggleCompass: () => toggleCompass(),
      toggleGm: function () { this.gmOpen = !this.gmOpen; this.render(); }
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/voyage-hud.hbs` }
  };

  gmOpen = false;

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const s = voyageState();
    if (!s) return { ...context, off: true };
    const isGM = game.user.isGM;
    const curId = currentId(s);
    const mine = curId === game.user.id;
    const ratio = s.hullMax ? s.hull / s.hullMax : 0;

    const crewed = s.order.length > 0;
    const canAct = mine || isGM;
    const nameOf = (id) => game.users.get(id)?.name ?? "?";

    // Le gabarit repart de l'ancien angle ; _onRender tourne au plus court vers le nouveau.
    const angle = dirInfo(windDir(s)).angle;
    const from = this.windAngle ?? angle;
    this.windAngle = shortestTurn(from, angle);
    const wind = {
      from,
      label: dirLabel(windDir(s)),
      imposed: !!s.wind
    };

    return {
      ...context,
      isGM,
      gmOpen: isGM && this.gmOpen,
      compassOn: !!getLayout().compassOn,
      hull: s.hull, hullMax: s.hullMax,
      hullPct: Math.round(Math.max(0, Math.min(1, ratio)) * 100),
      hullLow: ratio <= 0.35,
      hullTicks: s.hullMax <= 40 ? s.hullMax : 10, // au-delà, un trait par PV serait illisible
      crew: s.order.map((id, i) => ({ id, name: nameOf(id), current: i === s.current, first: i === 0 })),
      mine,
      name: !crewed ? L("HSVOY.CrewEmpty") : mine ? L("HSVOY.You") : nameOf(curId),
      // Joueurs suivants, dans l'ordre de passage.
      next: [...s.order.slice(s.current + 1), ...s.order.slice(0, s.current)]
        .map((id) => ({ id, name: nameOf(id), color: String(game.users.get(id)?.color ?? "#5b4632") })),
      // Le bouton suffit quand on peut agir, sauf pour rappeler le résultat du dé.
      status: !crewed ? L("HSVOY.NoCrew")
        : s.phase === "move" ? L(s.roll === 1 ? "HSVOY.Status.move1" : "HSVOY.Status.move")
        : (s.phase === "roll" ? canAct : isGM) ? null : L(`HSVOY.Status.${s.phase}`),
      dice: `${s.dice || 1}D6`,
      reason: s.reason && s.reason !== "wind" && s.phase === "roll" ? L(`HSVOY.Reason.${s.reason}`) : null,
      roll: s.phase === "move" ? s.roll : null,
      canRoll: crewed && s.phase === "roll" && canAct,
      canValidate: crewed && s.phase === "move" && canAct,
      canUnlock: crewed && isGM && s.phase === "locked",
      canRefresh: isGM && !crewed,
      wind
    };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const arrow = this.element.querySelector(".hsvoy__arrow");
    if (!arrow) return;
    arrow.getBoundingClientRect(); // fixe l'angle de départ, sinon pas d'animation
    arrow.style.transform = `rotate(${this.windAngle}deg)`;
  }

  _onClose(options) {
    super._onClose?.(options);
    if (hud === this) hud = null;
  }
}
