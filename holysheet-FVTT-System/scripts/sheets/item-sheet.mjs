import { getHolySheetWorldConfig, SYSTEM_ID } from "../config.mjs";
import { dropUntouchedRichText, enrichHTML, pickImage, plainTextToHTML } from "../utils.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

/** Fiche d'objet `equipment`. Donnees identiques a la 0.2.x. */
export class HolySheetItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["holysheet", "hs-theme-cuir", "hs-sheet", "sheet", "item"],
    form: { submitOnChange: true, closeOnSubmit: false },
    position: { width: 540, height: 520 },
    window: { resizable: true },
    actions: {
      editItemImage: HolySheetItemSheet.#onEditImage
    }
  };

  static PARTS = {
    body: { template: `systems/${SYSTEM_ID}/templates/item/equipment-sheet.hbs`, scrollable: [".hs-scroll"] }
  };

  get title() {
    return this.item.name;
  }

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    parts.body.template = `systems/${SYSTEM_ID}/templates/item/${this.item.type}-sheet.hbs`;
    return parts;
  }

  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    const world = getHolySheetWorldConfig();
    const categories = [...(world.itemCategories ?? [])];
    if (this.item.system.category && !categories.includes(this.item.system.category)) {
      categories.push(this.item.system.category);
    }

    context.system = this.item.system;
    context.item = this.item;
    context.hs = {
      editable: this.isEditable,
      categoryChoices: categories.map((category) => ({ label: category, selected: category === this.item.system.category })),
      showArmorValue: isArmorCategory(this.item.system.category) || Number(this.item.system.armorValue) > 0,
      description: {
        raw: plainTextToHTML(this.item.system.description),
        enriched: await enrichHTML(this.item.system.description, this.item)
      }
    };
    return context;
  }

  /** N'ecrit un champ riche que s'il a vraiment change (voir utils.mjs). */
  _processFormData(event, form, formData) {
    const submitData = super._processFormData(event, form, formData);
    return dropUntouchedRichText(submitData, this.document, ["system.description"]);
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // Le champ armure n'apparait que pour les categories Armure / Vetement.
    this.element.addEventListener("change", (event) => {
      if (!event.target.matches("[data-item-category]")) return;
      this.element.querySelector("[data-armor-value-field]")?.classList.toggle("is-hidden", !isArmorCategory(event.target.value));
    });
  }

  static #onEditImage() {
    if (!this.isEditable) return;
    pickImage(this.item.img, (path) => this.item.update({ img: path }));
  }
}

function isArmorCategory(category) {
  const normalized = String(category ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return ["armure", "armures", "vetement", "vetements", "armor", "clothing"].includes(normalized);
}
