/**
 * Le lecteur EST la feuille de l'objet : quand un objet est lisible, Foundry
 * ouvre cette feuille partout où le système appelle `item.sheet.render()`
 * (clic dans l'inventaire, onglet Objets…). Fenêtre sans cadre : on ne voit que
 * le livre ; déplacement, outils et redimensionnement apparaissent au survol.
 */
import {
  MIN_PAGE_HEIGHT, MODULE_ID, buildViews, displayName, fitWindow, hasSpread, windowRatio
} from "./model.mjs";
import { getReadable, savePageHeight, savedPageHeight } from "./settings.mjs";
import { openClassicSheet, openWizard } from "./integration.mjs";

const { HandlebarsApplicationMixin, DocumentSheetV2 } = foundry.applications.api;

/** En dessous de cette largeur d'écran, un livre s'affiche page par page. */
const SINGLE_PAGE_BELOW = 900;
const TURN_DURATION = 650;

export class ReadableItemSheet extends HandlebarsApplicationMixin(DocumentSheetV2) {
  static DEFAULT_OPTIONS = {
    // Foundry n'ajoute la classe `application` (position absolue, etc.) qu'aux
    // fenêtres AVEC cadre : sans elle, setPosition n'a aucun effet visible.
    // On l'ajoute donc nous-mêmes.
    classes: ["application", "holysheet", "hs-theme-lueur", "ib-reader"],
    window: { frame: false, resizable: false },
    position: { width: 640, height: 640 },
    // Limité : un non-propriétaire peut ouvrir la fiche, mais ne voit que
    // l'objet fermé (contrôlé par `canRead`).
    viewPermission: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED,
    actions: {
      ibPrev: ReadableItemSheet.#onPrev,
      ibNext: ReadableItemSheet.#onNext,
      ibClose: ReadableItemSheet.#onClose,
      ibConfigure: ReadableItemSheet.#onConfigure,
      ibClassicSheet: ReadableItemSheet.#onClassicSheet
    }
  };

  static PARTS = {
    reader: { template: `modules/${MODULE_ID}/templates/reader.hbs` }
  };

  viewIndex = 0;
  views = [];
  single = false;
  animating = false;
  #onWindowResize = foundry.utils.debounce(() => this.#refreshLayout(), 150);
  #onKeyDown = event => this.#handleKey(event);

  get readable() {
    return getReadable(this.document);
  }

  get canRead() {
    return this.document.isOwner;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const data = this.readable;
    return Object.assign(context, {
      name: this.document.name,
      img: this.document.img,
      isGM: game.user.isGM,
      canRead: this.canRead,
      hasPages: Boolean(data?.pages.length)
    });
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    window.addEventListener("resize", this.#onWindowResize);
    // Écouteurs posés une seule fois : `this.element` survit aux re-rendus,
    // seules les parts sont remplacées.
    // Pas de cadre Foundry : la fenêtre passe au premier plan au clic.
    this.element.addEventListener("pointerdown", () => this.#raise(), { capture: true });
    this.#raise();
    this.element.addEventListener("keydown", this.#onKeyDown);
    this.#fitWindow({ center: true });
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element;
    root.querySelector("[data-grip]")?.addEventListener("pointerdown", event => this.#startDrag(event));
    root.querySelector("[data-resize]")?.addEventListener("pointerdown", event => this.#startResize(event));
    // Le livre lui-même se déplace à la souris.
    root.querySelector(".ib-stage")?.addEventListener("pointerdown", event => this.#startPageDrag(event));
    if (!options.isFirstRender) this.#fitWindow();
    this.#rebuildViews();
    this.#drawView();
    root.querySelector(".ib-root")?.focus({ preventScroll: true });
  }

  async close(options = {}) {
    window.removeEventListener("resize", this.#onWindowResize);
    return super.close(options);
  }

  /**
   * `bringToFront` de Foundry ne fait rien pour une fenêtre sans cadre : on
   * passe au-dessus de toutes les autres fenêtres nous-mêmes.
   */
  #raise() {
    const element = this.element;
    if (!element) return;
    let max = 0;
    for (const other of document.querySelectorAll(".application")) {
      if (other === element) continue;
      const z = Number.parseInt(getComputedStyle(other).zIndex, 10);
      if (Number.isFinite(z)) max = Math.max(max, z);
    }
    const current = Number.parseInt(element.style.zIndex, 10) || 0;
    if (current <= max) element.style.zIndex = String(max + 1);
  }

  /* ---- Vues et dessin ----------------------------------------------------- */

  #rebuildViews() {
    const data = this.readable;
    const anchor = this.views[this.viewIndex]?.pages.find(Boolean)?.src;
    this.single = Boolean(data) && hasSpread(data) && window.innerWidth < SINGLE_PAGE_BELOW;
    this.views = this.canRead ? buildViews(data, { single: this.single }) : [];
    // Garder la même page sous les yeux quand on passe de double à simple page.
    const found = anchor ? this.views.findIndex(view => view.pages.some(page => page?.src === anchor)) : -1;
    this.viewIndex = found >= 0 ? found : Math.min(this.viewIndex, Math.max(0, this.views.length - 1));
  }

  #pageElement(page, side) {
    const element = document.createElement("div");
    element.className = `ib-page ib-page-${side}`;
    if (!page) {
      element.classList.add("ib-blank");
      return element;
    }
    const img = document.createElement("img");
    img.src = page.src;
    img.alt = displayName(page);
    img.draggable = false;
    element.append(img);
    return element;
  }

  /** Construit le contenu de la scène pour une vue donnée. */
  #fillStage(stage, view) {
    const data = this.readable;
    const isOpenBook = hasSpread(data) && !this.single;
    stage.replaceChildren();
    stage.dataset.view = view.kind;
    // Livre fermé (couverture, 4e) : les commandes se recentrent sur la page.
    const solo = isOpenBook && view.kind !== "spread";
    stage.closest(".ib-root")?.classList.toggle("ib-solo", solo);
    if (view.kind === "spread") {
      stage.append(this.#pageElement(view.pages[0], "left"), this.#pageElement(view.pages[1], "right"));
    } else {
      // Couverture et 4e d'un écrit à doubles pages : une page centrée, livre fermé.
      // Sinon (note, recto-verso) : la page occupe toute la fenêtre.
      stage.append(this.#pageElement(view.pages[0], isOpenBook ? "solo" : "full"));
    }
  }

  #drawView() {
    const stage = this.element.querySelector("[data-stage]");
    const view = this.views[this.viewIndex];
    if (!stage || !view) return;
    this.#fillStage(stage, view);
    this.#updateChrome();
  }

  #updateChrome() {
    const root = this.element;
    const last = this.views.length - 1;
    root.querySelector(".ib-nav-prev")?.toggleAttribute("disabled", this.viewIndex <= 0);
    root.querySelector(".ib-nav-next")?.toggleAttribute("disabled", this.viewIndex >= last);
    const counter = root.querySelector("[data-counter]");
    if (counter) counter.textContent = this.views.length > 1 ? `${this.viewIndex + 1} / ${this.views.length}` : "";
  }

  get #reducedMotion() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }

  /* ---- Navigation ----------------------------------------------------------- */

  async goTo(index) {
    if (this.animating || index === this.viewIndex || index < 0 || index >= this.views.length) return;
    const from = this.views[this.viewIndex];
    const to = this.views[index];
    const forward = index > this.viewIndex;
    this.viewIndex = index;
    this.animating = true;
    try {
      if (this.#reducedMotion) this.#drawView();
      else if (from.kind === "spread" && to.kind === "spread") await this.#turnLeaf(from, to, forward);
      else await this.#turnSoft(forward);
    } finally {
      this.animating = false;
    }
  }

  /**
   * Page qui tourne entre deux doubles pages : une « feuille » pivote autour
   * de la reliure. Recto = page quittée, verso = page découverte. Sous la
   * feuille, la nouvelle double page est déjà posée ; l'autre moitié garde
   * l'ancienne page jusqu'à ce que la feuille la recouvre.
   */
  async #turnLeaf(from, to, forward) {
    const stage = this.element.querySelector("[data-stage]");
    this.#fillStage(stage, to);
    this.#updateChrome();
    const keptSide = forward ? "left" : "right";
    const kept = this.#pageElement(forward ? from.pages[0] : from.pages[1], keptSide);
    kept.classList.add("ib-under");
    const leaf = document.createElement("div");
    leaf.className = `ib-leaf ib-leaf-${forward ? "right" : "left"}`;
    const front = this.#pageElement(forward ? from.pages[1] : from.pages[0], "face");
    const back = this.#pageElement(forward ? to.pages[0] : to.pages[1], "face");
    front.classList.add("ib-leaf-front");
    back.classList.add("ib-leaf-back");
    leaf.append(front, back);
    stage.append(kept, leaf);
    const angle = forward ? -180 : 180;
    await leaf.animate(
      [{ transform: "rotateY(0deg)" }, { transform: `rotateY(${angle}deg)` }],
      { duration: TURN_DURATION, easing: "cubic-bezier(.45,.05,.35,1)" }
    ).finished.catch(() => {});
    kept.remove();
    leaf.remove();
  }

  /** Ouverture / fermeture du livre, page simple, recto-verso : fondu pivoté. */
  async #turnSoft(forward) {
    const stage = this.element.querySelector("[data-stage]");
    const out = stage.animate(
      [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `rotateY(${forward ? -12 : 12}deg)` }],
      { duration: 180, easing: "ease-in" }
    );
    await out.finished.catch(() => {});
    this.#drawView();
    await stage.animate(
      [{ opacity: 0, transform: `rotateY(${forward ? 12 : -12}deg)` }, { opacity: 1, transform: "none" }],
      { duration: 220, easing: "ease-out" }
    ).finished.catch(() => {});
  }

  #handleKey(event) {
    if (event.target.closest("input, textarea, select")) return;
    const keys = {
      ArrowRight: () => this.goTo(this.viewIndex + 1),
      ArrowDown: () => this.goTo(this.viewIndex + 1),
      PageDown: () => this.goTo(this.viewIndex + 1),
      " ": () => this.goTo(this.viewIndex + 1),
      ArrowLeft: () => this.goTo(this.viewIndex - 1),
      ArrowUp: () => this.goTo(this.viewIndex - 1),
      PageUp: () => this.goTo(this.viewIndex - 1),
      Home: () => this.goTo(0),
      End: () => this.goTo(this.views.length - 1)
    };
    const handler = keys[event.key];
    if (!handler) return;
    event.preventDefault();
    event.stopPropagation();
    handler();
  }

  /* ---- Taille, déplacement, redimensionnement ------------------------------- */

  #ratio() {
    return windowRatio(this.readable, { single: this.single });
  }

  #fitWindow({ center = false, pageHeight = null } = {}) {
    const data = this.readable;
    this.single = Boolean(data) && hasSpread(data) && window.innerWidth < SINGLE_PAGE_BELOW;
    const height = pageHeight ?? savedPageHeight(this.document) ?? this.position.height;
    const size = fitWindow({
      ratio: data && this.canRead ? this.#ratio() : 0.75,
      pageHeight: height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    });
    const position = { ...size };
    if (center) {
      position.left = Math.round((window.innerWidth - size.width) / 2);
      position.top = Math.round((window.innerHeight - size.height) / 2);
    } else {
      // Rester dans l'écran après un changement de format.
      position.left = Math.min(this.position.left, Math.max(0, window.innerWidth - size.width));
      position.top = Math.min(this.position.top, Math.max(0, window.innerHeight - size.height));
    }
    this.setPosition(position);
  }

  #refreshLayout() {
    if (!this.rendered) return;
    const wasSingle = this.single;
    this.#fitWindow({ pageHeight: this.position.height });
    if (wasSingle !== this.single) {
      this.#rebuildViews();
      this.#drawView();
    }
  }

  #track(event, onMove, onEnd) {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    const move = moveEvent => onMove(moveEvent.clientX - start.x, moveEvent.clientY - start.y);
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      onEnd?.();
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
  }

  #startDrag(event) {
    const { left, top } = this.position;
    this.#track(event, (dx, dy) => this.setPosition({ left: left + dx, top: top + dy }));
  }

  #startPageDrag(event) {
    if (event.button !== 0) return;
    const { left, top } = this.position;
    this.#track(event, (dx, dy) => this.setPosition({ left: left + dx, top: top + dy }));
  }

  /** Coin bas-droit : la hauteur suit la souris, la largeur suit le ratio. */
  #startResize(event) {
    const ratio = this.#ratio();
    const startHeight = this.position.height;
    const { left, top } = this.position;
    const maxHeight = Math.min(window.innerHeight - top, (window.innerWidth - left) / ratio);
    this.#track(event, (dx, dy) => {
      const delta = Math.abs(dx / ratio) > Math.abs(dy) ? dx / ratio : dy;
      const height = Math.round(Math.max(MIN_PAGE_HEIGHT, Math.min(maxHeight, startHeight + delta)));
      this.setPosition({ width: Math.round(height * ratio), height });
    }, () => savePageHeight(this.document, this.position.height));
  }

  /* ---- Actions -------------------------------------------------------------- */

  static #onPrev() {
    this.goTo(this.viewIndex - 1);
  }

  static #onNext() {
    this.goTo(this.viewIndex + 1);
  }

  static #onClose() {
    this.close();
  }

  static #onConfigure() {
    openWizard(this.document);
  }

  static #onClassicSheet() {
    openClassicSheet(this.document);
  }
}
