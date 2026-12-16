/**
 * HolySheet Theater — éditeur d'un élément de scène (décor, objet).
 *
 * Demande du 16 déc. :
 * - un nom, une variante de base « Normal », puis « Ajouter une variante » à
 *   volonté (chacune a un nom libre et une image) ;
 * - « Importer des images » en lot : un fichier dont le nom correspond au nom
 *   d'une variante y est rangé tout seul (casse, accents et séparateurs
 *   ignorés, préfixe du nom de l'élément accepté : « coffre-ouvert.png » va
 *   dans la variante « Ouvert » de « Coffre ») ;
 * - les autres images vont dans la RÉSERVE, d'où on les attribue (glisser, ou
 *   clic image puis clic case). On NE crée PAS de variante automatiquement
 *   (choix utilisateur) ; la réserve est conservée avec l'élément ;
 * - options : joueurs autorisés à changer la variante (sinon MJ seulement).
 * Rien n'est enregistré avant « Enregistrer ».
 */

import { MODULE_ID, BASE_VARIANT, localize, format } from "./constants.mjs";
import { getElement, newElement, saveElement, elementUploadDir } from "./elements.mjs";
import { ensureDir } from "./set-editor.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const FilePickerClass = () => foundry.applications.apps.FilePicker.implementation;
const DRAG_KEY = "hstImage";

/** « Coffre ouvert.PNG » → « coffreouvert » : base de comparaison des noms. */
function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

export class ElementEditor extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["holysheet", "hs-theme-lueur", "hst-window", "hst-editor-window"],
    position: { width: 580, height: "auto" },
    window: { icon: "fa-solid fa-chess-rook", resizable: true },
    actions: {
      importImages: ElementEditor.#onImport,
      addVariant: ElementEditor.#onAddVariant,
      removeVariant: ElementEditor.#onRemoveVariant,
      pickImage: ElementEditor.#onPick,
      clickSlot: ElementEditor.#onClickSlot,
      browseImage: ElementEditor.#onBrowse,
      clearImage: ElementEditor.#onClear,
      saveElement: ElementEditor.#onSave
    }
  };

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/element-editor.hbs` } };

  constructor(draft, options = {}) {
    super({ id: `hst-element-editor-${draft.id}`, ...options });
    this.draft = draft;           // brouillon complet de l'élément (voir elements.mjs)
    this.selected = null;         // image cliquée, en attente d'une case
    this.busy = false;
    this.focusVariant = null;     // variante dont on veut le curseur dans le nom après rendu
  }

  get title() {
    return this.draft.name
      ? format("HST.ElementEditor.Title", { name: this.draft.name })
      : localize("HST.ElementEditor.NewTitle");
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const d = this.draft;
    context.name = d.name;
    context.busy = this.busy;
    context.variants = d.variants.map((v) => ({
      ...v,
      isBase: v.id === BASE_VARIANT,
      selected: Boolean(this.selected && v.src && this.selected === v.src)
    }));
    context.pool = d.pool.map((src) => ({ src, selected: src === this.selected }));
    context.hasSelection = Boolean(this.selected);
    context.players = game.users.filter((u) => !u.isGM).map((u) => ({
      id: u.id,
      name: u.name,
      checked: d.players.includes(u.id)
    }));
    context.canSave = Boolean(d.variants[0]?.src) && !this.busy;
    return context;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;

    // Champs texte : on met à jour le brouillon sans re-rendre (le curseur reste en place).
    root.querySelector("input[name=elementName]")?.addEventListener("input", (event) => {
      this.draft.name = event.target.value;
    });
    for (const input of root.querySelectorAll("input[data-variant-name]")) {
      input.addEventListener("input", () => {
        const v = this.#variant(input.dataset.variantName);
        if (v) v.name = input.value;
      });
    }
    for (const box of root.querySelectorAll("input[data-player]")) {
      box.addEventListener("change", () => {
        const set = new Set(this.draft.players);
        if (box.checked) set.add(box.dataset.player);
        else set.delete(box.dataset.player);
        this.draft.players = Array.from(set);
      });
    }

    const file = root.querySelector("input[data-file-input]");
    file?.addEventListener("change", () => {
      const files = Array.from(file.files ?? []);
      file.value = "";
      this.#importFiles(files);
    });

    for (const img of root.querySelectorAll("[data-drag-src]")) {
      img.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData("text/plain", JSON.stringify({ [DRAG_KEY]: img.dataset.dragSrc }));
      });
    }

    for (const slot of root.querySelectorAll(".hst-slot[data-variant]")) {
      slot.addEventListener("dragover", (event) => { event.preventDefault(); slot.classList.add("is-over"); });
      slot.addEventListener("dragleave", () => slot.classList.remove("is-over"));
      slot.addEventListener("drop", (event) => {
        event.preventDefault();
        event.stopPropagation();
        slot.classList.remove("is-over");
        // Image interne d'abord : glisser une <img> de la réserve fournit AUSSI un
        // fichier dans dataTransfer.files, qui serait sinon re-téléversé en double.
        const src = this.#readDrag(event);
        if (src) return this.#assign(slot.dataset.variant, src);
        const files = Array.from(event.dataTransfer.files ?? []);
        if (files.length) this.#importFiles(files, slot.dataset.variant);
      });
    }

    if (this.focusVariant) {
      const input = root.querySelector(`input[data-variant-name="${this.focusVariant}"]`);
      input?.focus();
      input?.select();
      this.focusVariant = null;
    }
  }

  /** Fichiers lâchés ailleurs dans la fenêtre : import en lot (écouteur posé une fois, sur la racine). */
  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    // Nouvel élément : le curseur va directement dans le nom.
    if (!this.draft.name) this.element.querySelector("input[name=elementName]")?.focus();
    this.element.addEventListener("dragover", (event) => event.preventDefault());
    this.element.addEventListener("drop", (event) => {
      if (this.#readDrag(event)) return;            // image interne lâchée hors d'une case : rien à importer
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (!files.length) return;
      event.preventDefault();
      this.#importFiles(files);
    });
  }

  #variant(id) {
    return this.draft.variants.find((v) => v.id === id) ?? null;
  }

  #readDrag(event) {
    try {
      return JSON.parse(event.dataTransfer.getData("text/plain"))?.[DRAG_KEY] ?? null;
    } catch {
      return null;
    }
  }

  #toPool(src) {
    if (src && !this.draft.pool.includes(src)) this.draft.pool.push(src);
  }

  /** Range `src` dans la variante `id`. L'image qui y était retourne dans la réserve (ou est échangée). */
  #assign(id, src) {
    const target = this.#variant(id);
    if (!target) return;
    const previous = target.src;
    const from = this.draft.variants.find((v) => v.id !== id && v.src === src);
    if (from) from.src = previous || "";
    else if (previous !== src) this.#toPool(previous);
    this.draft.pool = this.draft.pool.filter((p) => p !== src);
    target.src = src;
    this.selected = null;
    this.render();
  }

  /** Variante dont le nom correspond au fichier (avec ou sans le nom de l'élément devant). */
  #matchVariant(fileName) {
    const base = normalize(fileName.replace(/\.[^.]+$/, ""));
    const prefix = normalize(this.draft.name);
    const candidates = new Set([base]);
    if (prefix && base.startsWith(prefix)) candidates.add(base.slice(prefix.length));
    // « coffre.png » seul = la variante de base.
    if (prefix && base === prefix) return this.draft.variants[0];
    return this.draft.variants.find((v) => {
      const name = normalize(v.name);
      return name && candidates.has(name);
    }) ?? null;
  }

  async #importFiles(files, targetId = null) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    this.busy = true;
    this.render();
    let failed = 0;
    let pooled = 0;
    try {
      const dir = elementUploadDir(this.draft);
      await ensureDir(dir);
      for (const file of images) {
        try {
          // Préfixe horodaté : évite qu'un navigateur garde une ancienne image en cache.
          const safe = file.name.replace(/[^\w.-]+/g, "_");
          const renamed = new File([file], `${Date.now()}-${safe}`, { type: file.type });
          const response = await FilePickerClass().upload("data", dir, renamed, {}, { notify: false });
          if (!response?.path) throw new Error("upload failed");
          const variant = targetId ? this.#variant(targetId) : this.#matchVariant(file.name);
          // Rangement auto seulement dans une case vide ; une case visée explicitement est remplacée.
          if (variant && (targetId || !variant.src)) {
            this.#toPool(variant.src);
            variant.src = response.path;
          } else {
            this.#toPool(response.path);
            pooled += 1;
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
    if (pooled) ui.notifications.info(format("HST.ElementEditor.Pooled", { count: pooled }));
  }

  static #onImport() {
    this.element.querySelector("input[data-file-input]")?.click();
  }

  static #onAddVariant() {
    const id = foundry.utils.randomID();
    const n = this.draft.variants.length;
    this.draft.variants.push({ id, name: format("HST.ElementEditor.VariantN", { n }), src: "" });
    this.focusVariant = id;
    this.render();
  }

  static #onRemoveVariant(event, target) {
    event.stopPropagation();
    const id = target.dataset.variant;
    if (id === BASE_VARIANT) return;
    const v = this.#variant(id);
    if (!v) return;
    this.#toPool(v.src);
    this.draft.variants = this.draft.variants.filter((x) => x.id !== id);
    this.render();
  }

  static #onPick(event, target) {
    event.stopPropagation();
    const src = target.dataset.dragSrc;
    const slot = target.closest(".hst-slot[data-variant]");
    if (this.selected && this.selected !== src && slot) return this.#assign(slot.dataset.variant, this.selected);
    this.selected = this.selected === src ? null : src;
    this.render();
  }

  static #onClickSlot(event, target) {
    // Un clic dans le champ du nom ne doit pas ranger l'image sélectionnée.
    if (!this.selected || event.target.closest("input, button")) return;
    this.#assign(target.dataset.variant, this.selected);
  }

  static #onBrowse(event, target) {
    event.stopPropagation();
    const id = target.dataset.variant;
    const FP = FilePickerClass();
    new FP({
      type: "image",
      current: this.#variant(id)?.src || elementUploadDir(this.draft),
      callback: (path) => this.#assign(id, path)
    }).render(true);
  }

  static #onClear(event, target) {
    event.stopPropagation();
    const v = this.#variant(target.dataset.variant);
    if (!v) return;
    this.#toPool(v.src);
    v.src = "";
    this.render();
  }

  static async #onSave() {
    const d = this.draft;
    d.name = d.name.trim();
    if (!d.name) return ui.notifications.warn(localize("HST.ElementEditor.NameRequired"));
    if (!d.variants[0]?.src) return ui.notifications.warn(localize("HST.ElementEditor.BaseRequired"));
    // Une variante sans nom reprend un nom par défaut plutôt que d'être invisible dans le menu.
    d.variants.forEach((v, i) => { v.name = v.name.trim() || format("HST.ElementEditor.VariantN", { n: i }); });
    await saveElement(foundry.utils.deepClone(d));
    ui.notifications.info(format("HST.Notify.ElementSaved", { name: d.name }));
    this.close();
  }
}

/** Ouvre l'éditeur d'un élément existant, ou d'un nouvel élément si `id` est vide. */
export function openElementEditor(id = null) {
  const existing = id ? foundry.applications.instances.get(`hst-element-editor-${id}`) : null;
  if (existing) return existing.render({ force: true });
  const source = id ? getElement(id) : null;
  const draft = source ?? newElement();
  // Anciennes données éventuelles : on garantit la forme attendue.
  draft.pool ??= [];
  draft.players ??= [];
  const app = new ElementEditor(draft);
  app.render({ force: true });
  return app;
}
