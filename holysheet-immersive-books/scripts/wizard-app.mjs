/**
 * Assistant MJ en 2 écrans : Nom et format → Pages. Un seul type d'écrit :
 * une seule page fait une note, plusieurs pages font un livre.
 */
import {
  FLAG_KEY, FORMATS, MODULE_ID, SHEET_ID, bookRoles, createReadable,
  displayName, isImageName, isPdfName, moveItem, pageRatio, sortByName
} from "./model.mjs";
import { canUpload, importPdf, measureRatio, uploadImage } from "./storage.mjs";
import { format, getReadable, localize } from "./settings.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export class ReadableWizard extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["holysheet", "hs-theme-lueur", "ib-wizard-window"],
    window: { icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 640, height: "auto" },
    actions: {
      pickFormat: ReadableWizard.#onPickFormat,
      nextStep: ReadableWizard.#onNextStep,
      previousStep: ReadableWizard.#onPreviousStep,
      browse: ReadableWizard.#onBrowse,
      fromFoundry: ReadableWizard.#onFromFoundry,
      removePage: ReadableWizard.#onRemovePage,
      removeReading: ReadableWizard.#onRemoveReading,
      finish: ReadableWizard.#onFinish
    }
  };

  static PARTS = {
    wizard: { template: `modules/${MODULE_ID}/templates/wizard.hbs` }
  };

  /**
   * @param {Item} item
   * @param {object} [options]
   * @param {boolean} [options.deleteOnCancel]  Objet tout juste créé par
   *   « Créer un écrit » : supprimé si l'assistant est fermé sans terminer.
   */
  constructor(item, { deleteOnCancel = false, ...options } = {}) {
    super({ ...options, id: `ib-wizard-${item.id}` });
    this.item = item;
    this.deleteOnCancel = deleteOnCancel;
    this.finished = false;
    const existing = getReadable(item);
    this.wasReadable = Boolean(existing && item.getFlag("core", "sheetClass") === SHEET_ID);
    this.data = existing ?? createReadable();
    // Un écrit existant s'ouvre directement sur ses pages.
    this.step = existing?.pages.length ? "images" : "setup";
    this.busy = false;
    this.progress = "";
    this.dragIndex = null;
    // Nom saisi dans le 1er écran, appliqué à l'objet en terminant.
    this.itemName = item.name;
  }

  get title() {
    return format("Wizard.Title", { name: this.itemName ?? this.item.name });
  }

  get #stepOrder() {
    return ["setup", "images"];
  }

  async _prepareContext() {
    const order = this.#stepOrder;
    const current = order.indexOf(this.step);
    const steps = order.map((id, index) => ({
      number: index + 1,
      label: localize(`Wizard.Step${id.charAt(0).toUpperCase()}${id.slice(1)}`),
      active: id === this.step,
      done: index < current
    }));
    const roles = bookRoles(this.data);
    const single = this.data.pages.length === 1;
    const badges = { cover: localize("Wizard.CoverBadge"), back: localize("Wizard.BackBadge") };
    return {
      itemName: this.itemName,
      steps,
      isStepSetup: this.step === "setup",
      isStepImages: this.step === "images",
      isFirstStep: current === 0,
      isLastStep: current === order.length - 1,
      // Couverture / 4e n'ont de sens qu'à partir de 2 pages.
      showToggles: this.data.pages.length >= 2,
      cover: this.data.cover,
      back: this.data.back,
      busy: this.busy,
      progress: this.progress,
      wasReadable: this.wasReadable,
      thumbRatio: pageRatio(this.data),
      pageCount: format("Wizard.PageCount", { count: this.data.pages.length }),
      formats: Object.entries(FORMATS).map(([id, size]) => ({
        id,
        isAuto: !size,
        width: size?.width ?? 3,
        height: size?.height ?? 4,
        label: localize(`Formats.${id}`),
        selected: this.data.format === id
      })),
      pages: this.data.pages.map((page, index) => ({
        ...page,
        index,
        name: displayName(page),
        badge: single ? "" : badges[roles[index]] ?? ""
      }))
    };
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element;
    root.querySelector("[data-file-input]")?.addEventListener("change", event => {
      this.#addFiles([...event.target.files]);
      event.target.value = "";
    });
    const nameInput = root.querySelector("[data-name]");
    nameInput?.addEventListener("input", () => { this.itemName = nameInput.value; });
    if (nameInput && options.isFirstRender && this.deleteOnCancel) nameInput.select();
    root.querySelectorAll("[data-toggle]").forEach(input => input.addEventListener("change", () => {
      this.data[input.dataset.toggle] = input.checked;
      this.render();
    }));
    this.#activateDropZone(root.querySelector(".ib-wizard-body"));
    this.#activateReorder(root);
  }

  async close(options = {}) {
    if (this.deleteOnCancel && !this.finished && !this.busy) {
      await this.item.delete().catch(() => {});
    }
    return super.close(options);
  }

  /* ---- Fichiers ------------------------------------------------------------- */

  #activateDropZone(area) {
    if (!area || this.step !== "images") return;
    const zone = area.querySelector("[data-drop]");
    const hasFiles = event => [...(event.dataTransfer?.types ?? [])].includes("Files");
    area.addEventListener("dragover", event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      zone?.classList.add("over");
    });
    area.addEventListener("dragleave", event => {
      if (!area.contains(event.relatedTarget)) zone?.classList.remove("over");
    });
    area.addEventListener("drop", event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      zone?.classList.remove("over");
      this.#addFiles([...event.dataTransfer.files]);
    });
  }

  #setProgress(text) {
    this.progress = text;
    const element = this.element?.querySelector("[data-progress]");
    if (element) element.textContent = text;
  }

  /**
   * Images triées par nom puis envoyées une à une ; chaque PDF est découpé en
   * pages à la suite. Les formats inconnus sont ignorés avec un avertissement.
   */
  async #addFiles(files) {
    if (this.busy || !files.length) return;
    if (!canUpload()) return ui.notifications.error(localize("Notify.NoUpload"));
    const images = sortByName(files.filter(file => isImageName(file.name)));
    const pdfs = sortByName(files.filter(file => isPdfName(file.name)));
    const ignored = files.length - images.length - pdfs.length;
    if (ignored) ui.notifications.warn(format("Notify.Ignored", { count: ignored }));

    this.busy = true;
    await this.render();
    const added = [];
    try {
      for (const [index, file] of images.entries()) {
        this.#setProgress(format("Wizard.Importing", { done: index, total: images.length }));
        try {
          added.push(await uploadImage(this.item, file));
        } catch (error) {
          console.error(`${MODULE_ID} |`, error);
          ui.notifications.error(format("Notify.UploadFailed", { name: file.name }));
        }
      }
      for (const file of pdfs) {
        this.#setProgress(format("Wizard.PdfRendering", { done: 0, total: "…" }));
        try {
          added.push(...await importPdf(this.item, file, (done, total) => {
            this.#setProgress(format("Wizard.PdfRendering", { done, total }));
          }));
        } catch (error) {
          console.error(`${MODULE_ID} |`, error);
          ui.notifications.error(localize("Notify.PdfFailed"));
        }
      }
    } finally {
      this.busy = false;
      this.progress = "";
    }
    this.#appendPages(added);
    this.render();
  }

  #appendPages(pages) {
    this.data.pages = [...this.data.pages, ...pages];
  }

  /* ---- Réordonner par glisser-déposer --------------------------------------- */

  #activateReorder(root) {
    root.querySelectorAll(".ib-thumb").forEach(thumb => {
      const index = Number(thumb.dataset.index);
      thumb.addEventListener("dragstart", event => {
        this.dragIndex = index;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(index));
        thumb.classList.add("dragging");
      });
      thumb.addEventListener("dragend", () => {
        this.dragIndex = null;
        thumb.classList.remove("dragging");
      });
      thumb.addEventListener("dragover", event => {
        if (this.dragIndex === null) return;
        event.preventDefault();
        thumb.classList.add("drop-target");
      });
      thumb.addEventListener("dragleave", () => thumb.classList.remove("drop-target"));
      thumb.addEventListener("drop", event => {
        if (this.dragIndex === null) return;
        event.preventDefault();
        event.stopPropagation();
        this.data.pages = moveItem(this.data.pages, this.dragIndex, index);
        this.dragIndex = null;
        this.render();
      });
    });
  }

  /* ---- Actions -------------------------------------------------------------- */

  static #onPickFormat(_event, target) {
    this.data.format = target.dataset.format;
    this.render();
  }

  static #onNextStep() {
    const order = this.#stepOrder;
    this.step = order[Math.min(order.indexOf(this.step) + 1, order.length - 1)];
    this.render();
  }

  static #onPreviousStep() {
    if (this.busy) return;
    const order = this.#stepOrder;
    this.step = order[Math.max(order.indexOf(this.step) - 1, 0)];
    this.render();
  }

  static #onBrowse() {
    if (this.busy) return;
    this.element.querySelector("[data-file-input]")?.click();
  }

  static #onFromFoundry() {
    if (this.busy) return;
    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    new FP({
      type: "image",
      callback: path => {
        this.#appendPages([{ src: path, name: decodeURIComponent(path.split("/").pop()) }]);
        this.render();
      }
    }).render(true);
  }

  static #onRemovePage(_event, target) {
    if (this.busy) return;
    this.data.pages.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static async #onRemoveReading() {
    if (this.busy) return;
    const confirmed = await DialogV2.confirm({
      window: { title: localize("Actions.RemoveReading") },
      content: `<p>${format("Wizard.RemoveConfirm", { name: foundry.utils.escapeHTML?.(this.item.name) ?? this.item.name })}</p>`,
      rejectClose: false
    });
    if (!confirmed) return;
    this.finished = true;
    // Chaîne vide = feuille par défaut du type, comme le fait la config de feuille.
    await this.item.update({ "flags.core.sheetClass": "" });
    await this.item.unsetFlag(MODULE_ID, FLAG_KEY);
    ui.notifications.info(format("Notify.Removed", { name: this.item.name }));
    await this.close();
    this.item.sheet?.render({ force: true });
  }

  static async #onFinish() {
    if (this.busy) return ui.notifications.warn(localize("Wizard.Busy"));
    if (!this.data.pages.length) return ui.notifications.warn(localize("Notify.NoPages"));
    const data = foundry.utils.deepClone(this.data);
    // Format libre : le ratio suit la première image.
    data.ratio = data.format === "auto" ? await measureRatio(data.pages[0].src) : null;
    const update = {
      [`flags.${MODULE_ID}.${FLAG_KEY}`]: data,
      "flags.core.sheetClass": SHEET_ID
    };
    const name = this.itemName?.trim();
    if (name && name !== this.item.name) update.name = name;
    // Une icône par défaut est remplacée par la couverture, plus parlante dans l'inventaire.
    const defaultIcons = [Item.implementation?.DEFAULT_ICON, Item.DEFAULT_ICON, "icons/svg/item-bag.svg"];
    if (!this.item.img || defaultIcons.includes(this.item.img)) update.img = data.pages[0].src;
    this.finished = true;
    await this.item.update(update);
    ui.notifications.info(format("Notify.Saved", { name: this.item.name }));
    await this.close();
    this.item.sheet?.render({ force: true });
  }
}

/** Une seule fenêtre d'assistant par objet. */
export function openWizard(item, options = {}) {
  const existing = foundry.applications.instances.get(`ib-wizard-${item.id}`);
  if (existing) return existing.render({ force: true });
  return new ReadableWizard(item, options).render({ force: true });
}
