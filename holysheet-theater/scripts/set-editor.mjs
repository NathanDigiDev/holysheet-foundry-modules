/**
 * HolySheet Theater — éditeur d'un jeu d'illustrations.
 *
 * Retour utilisateur du 15 déc. : on téléverse TOUTES les images d'un coup,
 * puis on les range dans les bonnes cases. Donc :
 * - « Importer des images » (sélection multiple) ou glisser des fichiers depuis
 *   l'ordinateur sur la fenêtre ;
 * - chaque fichier est rangé automatiquement si son nom évoque une expression
 *   (neutral / neutre, smiling / souriant, …), sinon il va dans la réserve ;
 * - on glisse une image de la réserve (ou d'une autre case) sur une case, ou
 *   on clique une image puis une case. L'image remplacée retourne dans la réserve.
 * Rien n'est écrit sur l'acteur avant « Enregistrer ».
 */

import { MODULE_ID, EXPRESSIONS, exprLabel, localize, format } from "./constants.mjs";
import { getImages, saveSet, uploadDir } from "./sets.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const FilePickerClass = () => foundry.applications.apps.FilePicker.implementation;
const DRAG_KEY = "hstImage";

/** Mots-clés (EN + FR, sans accents) reconnus dans les noms de fichiers. */
const KEYWORDS = {
  neutral: ["neutral", "neutre", "normal", "default", "defaut"],
  smiling: ["smil", "sourir", "happy", "joy", "content", "rire"],
  sad: ["sad", "trist", "cry", "pleur"],
  angry: ["angry", "anger", "enerv", "colere", "fach", "furi", "rage"],
  shocked: ["shock", "choqu", "surpri", "stupe"],
  scared: ["scare", "fear", "afraid", "effray", "peur", "terrif"],
  pensive: ["pensi", "think", "reflech", "songeu", "doubt"],
  asleep: ["sleep", "asleep", "endormi", "dort", "dodo"]
};

function guessExpression(fileName) {
  const name = fileName.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  for (const [expr, words] of Object.entries(KEYWORDS)) {
    if (words.some((w) => name.includes(w))) return expr;
  }
  return null;
}

/** Crée le dossier (et ses parents) s'il n'existe pas encore. */
export async function ensureDir(path) {
  const FP = FilePickerClass();
  let current = "";
  for (const part of path.split("/")) {
    const parent = current;
    current = current ? `${current}/${part}` : part;
    const listing = await FP.browse("data", parent).catch(() => null);
    const exists = listing?.dirs?.some((d) => decodeURIComponent(d) === current);
    if (!exists) await FP.createDirectory("data", current).catch(() => null);
  }
}

export class SetEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["holysheet", "hs-theme-lueur", "hst-window", "hst-editor-window"],
    position: { width: 560, height: "auto" },
    window: { icon: "fa-solid fa-masks-theater", resizable: true },
    actions: {
      importImages: SetEditor.#onImport,
      pickImage: SetEditor.#onPick,
      clickSlot: SetEditor.#onClickSlot,
      browseImage: SetEditor.#onBrowse,
      clearImage: SetEditor.#onClear,
      saveSet: SetEditor.#onSave
    }
  };

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/set-editor.hbs` } };

  constructor(actor, options = {}) {
    super({ id: `hst-editor-${actor.id}`, ...options });
    this.actor = actor;
    this.images = { ...getImages(actor) };   // case → chemin (brouillon)
    this.pool = [];                           // images importées pas encore rangées
    this.selected = null;                     // image cliquée, en attente d'une case
    this.busy = false;
  }

  get title() {
    return format("HST.Editor.Title", { name: this.actor.name });
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.actorName = this.actor.name;
    context.actorImg = this.actor.img;
    context.busy = this.busy;
    context.slots = EXPRESSIONS.map((e) => ({
      id: e.id,
      icon: e.icon,
      label: exprLabel(e.id),
      src: this.images[e.id] || "",
      required: e.id === "neutral",
      selected: this.selected && this.selected === this.images[e.id]
    }));
    context.pool = this.pool.map((src) => ({ src, selected: src === this.selected }));
    context.hasSelection = Boolean(this.selected);
    context.canSave = Boolean(this.images.neutral) && !this.busy;
    return context;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;

    const input = root.querySelector("input[data-file-input]");
    input?.addEventListener("change", () => {
      const files = Array.from(input.files ?? []);
      input.value = "";
      this.#importFiles(files);
    });

    // Images glissables (réserve et cases remplies).
    for (const img of root.querySelectorAll("[data-drag-src]")) {
      img.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData("text/plain", JSON.stringify({ [DRAG_KEY]: img.dataset.dragSrc }));
      });
    }

    // Cases : reçoivent une image de la réserve, d'une autre case, ou un fichier de l'ordinateur.
    for (const slot of root.querySelectorAll(".hst-slot[data-expr]")) {
      slot.addEventListener("dragover", (event) => { event.preventDefault(); slot.classList.add("is-over"); });
      slot.addEventListener("dragleave", () => slot.classList.remove("is-over"));
      slot.addEventListener("drop", (event) => {
        event.preventDefault();
        event.stopPropagation();
        slot.classList.remove("is-over");
        // Image interne d'abord : glisser une <img> de la réserve fournit AUSSI un
        // fichier dans dataTransfer.files, qui serait sinon re-téléversé en double.
        const src = this.#readDrag(event);
        if (src) return this.#assign(slot.dataset.expr, src);
        const files = Array.from(event.dataTransfer.files ?? []);
        if (files.length) this.#importFiles(files, slot.dataset.expr);
      });
    }

  }

  /**
   * N'importe où ailleurs dans la fenêtre : import de fichiers en vrac.
   * Sur la racine, qui survit aux re-rendus : à brancher une seule fois.
   */
  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    this.element.addEventListener("dragover", (event) => event.preventDefault());
    this.element.addEventListener("drop", (event) => {
      if (this.#readDrag(event)) return;            // image interne lâchée hors d'une case : rien à importer
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (!files.length) return;
      event.preventDefault();
      this.#importFiles(files);
    });
  }

  #readDrag(event) {
    try {
      return JSON.parse(event.dataTransfer.getData("text/plain"))?.[DRAG_KEY] ?? null;
    } catch {
      return null;
    }
  }

  /** Range `src` dans la case `expr`. L'image qui y était retourne dans la réserve. */
  #assign(expr, src) {
    const previous = this.images[expr];
    // Si l'image venait d'une autre case, on échange les deux.
    const fromSlot = Object.keys(this.images).find((k) => k !== expr && this.images[k] === src);
    if (fromSlot) this.images[fromSlot] = previous || "";
    else if (previous && previous !== src && !this.pool.includes(previous)) this.pool.push(previous);
    this.pool = this.pool.filter((p) => p !== src);
    this.images[expr] = src;
    this.selected = null;
    this.render();
  }

  async #importFiles(files, targetExpr = null) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    this.busy = true;
    this.render();
    let failed = 0;
    try {
      const dir = uploadDir(this.actor);
      await ensureDir(dir);
      for (const file of images) {
        try {
          // Préfixe horodaté : évite qu'un navigateur garde une ancienne image en cache.
          const safe = file.name.replace(/[^\w.-]+/g, "_");
          const renamed = new File([file], `${Date.now()}-${safe}`, { type: file.type });
          const response = await FilePickerClass().upload("data", dir, renamed, {}, { notify: false });
          if (!response?.path) throw new Error("upload failed");
          const expr = targetExpr ?? guessExpression(file.name);
          if (expr && (targetExpr || !this.images[expr])) {
            if (this.images[expr]) this.pool.push(this.images[expr]);
            this.images[expr] = response.path;
          } else {
            this.pool.push(response.path);
          }
        } catch (err) {
          failed += 1;
          console.error(`${MODULE_ID} | upload ${file.name}`, err);
        }
      }
    } finally {
      this.busy = false;
      this.render();
    }
    if (failed) ui.notifications.error(format("HST.Notify.UploadFailed", { count: failed }));
  }

  static #onImport() {
    this.element.querySelector("input[data-file-input]")?.click();
  }

  /** Clic sur une image : la sélectionne (re-clic = désélection). */
  static #onPick(event, target) {
    event.stopPropagation();
    const src = target.dataset.dragSrc;
    // Une image est déjà choisie et on clique l'image d'une case : on l'y range.
    const slot = target.closest(".hst-slot[data-expr]");
    if (this.selected && this.selected !== src && slot) return this.#assign(slot.dataset.expr, this.selected);
    this.selected = this.selected === src ? null : src;
    this.render();
  }

  /** Clic sur une case alors qu'une image est sélectionnée : on l'y range. */
  static #onClickSlot(_event, target) {
    if (!this.selected) return;
    this.#assign(target.dataset.expr, this.selected);
  }

  static #onBrowse(event, target) {
    event.stopPropagation();
    const expr = target.dataset.expr;
    const FP = FilePickerClass();
    new FP({
      type: "image",
      current: this.images[expr] || uploadDir(this.actor),
      callback: (path) => this.#assign(expr, path)
    }).render(true);
  }

  static #onClear(event, target) {
    event.stopPropagation();
    const expr = target.dataset.expr;
    const src = this.images[expr];
    if (src && !this.pool.includes(src)) this.pool.push(src);
    this.images[expr] = "";
    this.render();
  }

  static async #onSave() {
    if (!this.images.neutral) return ui.notifications.warn(localize("HST.Notify.NeutralRequired"));
    await saveSet(this.actor, this.images);
    ui.notifications.info(format("HST.Notify.Saved", { name: this.actor.name }));
    this.close();
  }
}

export function openSetEditor(actor) {
  const existing = foundry.applications.instances.get(`hst-editor-${actor.id}`);
  const app = existing ?? new SetEditor(actor);
  app.render({ force: true });
  return app;
}
