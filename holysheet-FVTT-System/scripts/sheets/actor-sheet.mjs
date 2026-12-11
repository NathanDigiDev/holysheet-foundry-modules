import { clampPercent, getHolySheetWorldConfig, SYSTEM_ID } from "../config.mjs";
import { getCurrencyAdjustmentUpdate, getCurrencyNormalizeUpdate } from "../currency.mjs";
import { confirmDelete, promptCurrencyAdjustment, promptRollModifier, promptSpecialSkill } from "../dialogs.mjs";
import { promptRollD100 } from "../rolls.mjs";
import { clampNumber, dropUntouchedRichText, enrichHTML, localize, pickImage, plainTextToHTML } from "../utils.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * Fiche personnage / PNJ HolySheet.
 *
 * 0.3.0 — refonte ergonomique, donnees inchangees :
 * - Mode LECTURE par defaut : valeurs affichees en clair, clic = jet de des.
 *   Le cadenas de l'en-tete passe en mode EDITION (champs de saisie).
 *   Les valeurs de jeu (PV actuels, jauges, quantites, monnaies) restent
 *   modifiables en lecture : on les touche a chaque seance.
 * - La configuration du monde a quitte la fiche (voir apps/world-config.mjs).
 * - Toutes les interactions passent par les `actions` d'ApplicationV2.
 */
export class HolySheetActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** Mode edition (par fiche ouverte, non persiste). */
  _editMode = false;

  /** Onglet actif, conserve entre deux rendus. */
  _activeTab = "bio";

  static DEFAULT_OPTIONS = {
    classes: ["holysheet", "hs-theme-cuir", "hs-sheet", "sheet", "actor"],
    form: { submitOnChange: true, closeOnSubmit: false },
    position: { width: 860, height: 760 },
    window: { resizable: true },
    actions: {
      hsTab: HolySheetActorSheet.#onTab,
      toggleEditMode: HolySheetActorSheet.#onToggleEditMode,
      openWorldConfig: HolySheetActorSheet.#onOpenWorldConfig,
      editPortrait: HolySheetActorSheet.#onEditPortrait,
      roll: HolySheetActorSheet.#onRoll,
      editModifier: HolySheetActorSheet.#onEditModifier,
      createSpecialSkill: HolySheetActorSheet.#onCreateSpecialSkill,
      editSpecialSkill: HolySheetActorSheet.#onEditSpecialSkill,
      deleteSpecialSkill: HolySheetActorSheet.#onDeleteSpecialSkill,
      createItem: HolySheetActorSheet.#onCreateItem,
      openItem: HolySheetActorSheet.#onOpenItem,
      deleteItem: HolySheetActorSheet.#onDeleteItem,
      toggleEquip: HolySheetActorSheet.#onToggleEquip,
      adjustQuantity: HolySheetActorSheet.#onAdjustQuantity,
      adjustCurrency: HolySheetActorSheet.#onAdjustCurrency,
      normalizeCurrency: HolySheetActorSheet.#onNormalizeCurrency,
      toggleState: HolySheetActorSheet.#onToggleState
    }
  };

  static PARTS = {
    body: {
      template: `systems/${SYSTEM_ID}/templates/actor/character-sheet.hbs`,
      scrollable: [".hs-scroll"]
    }
  };

  get title() {
    return this.actor.name;
  }

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    parts.body.template = `systems/${SYSTEM_ID}/templates/actor/${this.actor.type}-sheet.hbs`;
    return parts;
  }

  /** Bouton « Configuration HolySheet » dans le menu de l'en-tete, pour le MJ. */
  _getHeaderControls() {
    const controls = super._getHeaderControls();
    if (game.user?.isGM) {
      controls.push({ icon: "fa-solid fa-sliders", label: "HOLYSHEET.Config.MenuName", action: "openWorldConfig" });
    }
    return controls;
  }

  async _prepareContext(options = {}) {
    const context = await super._prepareContext(options);
    const system = this.actor.system;
    const world = getHolySheetWorldConfig();
    const modules = world.sheetModules ?? {};
    const editable = this.isEditable;
    const editMode = editable && this._editMode;

    const tabs = [
      { id: "bio", icon: "fa-solid fa-feather-pointed", label: "HOLYSHEET.Label.Bio", enabled: modules.biography !== false },
      {
        id: "skills",
        icon: "fa-solid fa-list-check",
        label: "HOLYSHEET.Label.Skills",
        enabled: modules.skillsTab !== false && (modules.commonSkills !== false || modules.specialSkills !== false)
      },
      {
        id: "inventory",
        icon: "fa-solid fa-sack",
        label: "HOLYSHEET.Label.Inventory",
        enabled: modules.inventoryTab !== false && (modules.inventory !== false || modules.currency !== false)
      }
    ].filter((tab) => tab.enabled);
    if (!tabs.some((tab) => tab.id === this._activeTab)) this._activeTab = tabs[0]?.id ?? "bio";
    for (const tab of tabs) tab.active = tab.id === this._activeTab;

    context.system = system;
    context.actor = this.actor;
    context.hs = {
      modules: { ...modules, level: modules.level === true },
      editable,
      editMode,
      isGM: Boolean(game.user?.isGM),
      tabs,
      activeTab: Object.fromEntries(tabs.map((tab) => [tab.id, tab.active])),
      nameSize: getNameSize(this.actor.name),
      portrait: preparePortrait(system),
      armorTotal: this.#getArmorTotal(),
      aptitudes: this.#prepareRollables(world.aptitudes, system.aptitudeValues, "aptitude", "aptitudeValues"),
      commonSkills: this.#prepareRollables(world.commonSkills, system.commonSkillValues, "commonSkill", "commonSkillValues"),
      specialSkills: this.#prepareSpecialSkills(system),
      currencies: this.#prepareCurrencies(world.currencies, system),
      customStates: this.#prepareCustomStates(world.customStates, system),
      inventoryGroups: this.#prepareInventoryGroups(world.itemCategories, world.currencies),
      description: {
        raw: plainTextToHTML(system.description),
        enriched: await enrichHTML(system.description, this.actor)
      },
      history: {
        raw: plainTextToHTML(system.history),
        enriched: await enrichHTML(system.history, this.actor)
      }
    };
    return context;
  }

  /** Un re-rendu est en attente tant qu'un editeur de texte riche est ouvert. */
  #pendingRender = false;

  #hasOpenDraft() {
    return Array.from(this.element?.querySelectorAll("prose-mirror") ?? []).some((editor) => editor.open && editor.isDirty?.());
  }

  /**
   * Un re-rendu remplace le DOM : un editeur de texte riche ouvert perdrait le
   * texte en cours de saisie (clic sur un etat, modification du MJ, reglage du
   * monde...). Tant qu'un brouillon est ouvert, on DIFFERE le re-rendu au lieu
   * d'enregistrer a la place du joueur (ce qui ecraserait une version du MJ).
   * Le rendu differe part a la fermeture de l'editeur.
   */
  render(options = {}, _options = {}) {
    if (this.rendered && this.#hasOpenDraft()) {
      this.#pendingRender = true;
      return Promise.resolve(this);
    }
    return super.render(options, _options);
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const editor of this.element.querySelectorAll("prose-mirror")) {
      editor.addEventListener("close", () => {
        if (!this.#pendingRender) return;
        this.#pendingRender = false;
        this.render();
      });
    }
  }

  /** N'ecrit un champ riche que s'il a vraiment change (voir utils.mjs). */
  _processFormData(event, form, formData) {
    const submitData = super._processFormData(event, form, formData);
    return dropUntouchedRichText(submitData, this.document, ["system.description", "system.history"]);
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const html = this.element;

    // Clic droit sur un jet = bonus/malus permanent (comme en 0.2.x).
    html.addEventListener("contextmenu", (event) => {
      const target = event.target.closest("[data-action='roll']");
      if (!target) return;
      event.preventDefault();
      HolySheetActorSheet.#onEditModifier.call(this, event, target);
    });

    // Apercu en direct d'une jauge pendant qu'on la fait glisser.
    html.addEventListener("input", (event) => {
      const input = event.target.closest("[data-state-gauge]");
      if (!input) return;
      const max = Number(input.max || 0);
      const value = Number(input.value || 0);
      const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
      const gauge = input.closest(".hs-gauge");
      gauge?.style.setProperty("--hs-fill", `${percent}%`);
      const readout = gauge?.querySelector(".hs-gauge__value");
      if (readout) readout.textContent = `${value} / ${max}`;
    });

    // Valeur d'une competence speciale (stockee dans un tableau : pas de `name`).
    html.addEventListener("change", (event) => {
      const input = event.target.closest("[data-special-skill-value]");
      if (!input) return;
      event.stopPropagation();
      this.#updateSpecialSkill(input.dataset.specialSkillValue, { value: clampPercent(input.value) });
    }, { capture: true });
  }

  /* ------------------------------------------------------------------------ */
  /*  Preparation des donnees                                                  */
  /* ------------------------------------------------------------------------ */

  #prepareRollables(configured = [], stored = {}, group, path) {
    const modifiers = this.actor.system.rollModifiers?.[group] ?? {};
    return configured.map((entry) => {
      const modifier = Number(modifiers[entry.key] ?? 0);
      return {
        ...entry,
        group,
        value: clampPercent(stored?.[entry.key]?.value ?? entry.value ?? 30),
        modifier,
        modifierLabel: formatModifier(modifier),
        field: `system.${path}.${entry.key}.value`
      };
    });
  }

  #prepareSpecialSkills(system) {
    const modifiers = system.rollModifiers?.specialSkill ?? {};
    return (system.specialSkills ?? []).map((skill) => {
      const modifier = Number(modifiers[skill.id] ?? 0);
      return {
        ...skill,
        key: skill.id,
        label: skill.name,
        group: "specialSkill",
        value: clampPercent(skill.value ?? 30),
        modifier,
        modifierLabel: formatModifier(modifier)
      };
    });
  }

  #prepareCurrencies(configured = [], system) {
    return configured.map((currency) => ({
      ...currency,
      amount: Number(system.currencies?.[currency.key]?.amount ?? currency.amount ?? 0),
      field: `system.currencies.${currency.key}.amount`
    }));
  }

  #prepareCustomStates(configured = [], system) {
    return configured.map((state) => {
      const stored = system.customStates?.[state.key] ?? {};
      const isCheckbox = state.type === "checkbox";
      const max = Number(stored.max ?? state.max ?? 0);
      const value = Number(stored.value ?? state.value ?? 0);
      return {
        ...state,
        isCheckbox,
        isGauge: !isCheckbox,
        icon: state.icon || "icons/svg/aura.svg",
        color: state.color || "#d8b55f",
        value,
        max,
        percent: max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0,
        checked: Boolean(stored.checked ?? false),
        valueField: `system.customStates.${state.key}.value`
      };
    }).sort((left, right) => Number(right.isGauge) - Number(left.isGauge));
  }

  #prepareInventoryGroups(categories = [], currencies = []) {
    const groups = new Map();
    for (const item of this.actor.items.filter((entry) => entry.type === "equipment")) {
      const category = item.system.category || localize("HOLYSHEET.Default.Misc");
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push({
        id: item.id,
        img: item.img,
        name: item.name,
        system: item.system,
        priceLabel: formatItemPrice(item.system, currencies)
      });
    }

    return Array.from(groups, ([category, items]) => ({
      category,
      items: items.sort((a, b) => a.name.localeCompare(b.name))
    })).sort((left, right) => {
      const leftIndex = categories.indexOf(left.category);
      const rightIndex = categories.indexOf(right.category);
      if (leftIndex === -1 && rightIndex === -1) return left.category.localeCompare(right.category);
      if (leftIndex === -1) return 1;
      if (rightIndex === -1) return -1;
      return leftIndex - rightIndex;
    });
  }

  #getArmorTotal() {
    return this.actor.items
      .filter((item) => item.type === "equipment" && item.system.equipped)
      .reduce((total, item) => total + Math.max(0, Number(item.system.armorValue ?? 0)), 0);
  }

  async #updateSpecialSkill(id, changes) {
    const skills = foundry.utils.deepClone(this.actor.system.specialSkills ?? []);
    const skill = skills.find((entry) => entry.id === id);
    if (!skill) return;
    Object.assign(skill, changes);
    await this.actor.update({ "system.specialSkills": skills });
  }

  /* ------------------------------------------------------------------------ */
  /*  Actions (this = la fiche)                                                */
  /* ------------------------------------------------------------------------ */

  static #onTab(_event, target) {
    this._activeTab = target.dataset.tab;
    // Bascule visuelle immediate, sans re-rendu (garde le focus et le scroll).
    for (const element of this.element.querySelectorAll("[data-tab]")) {
      element.classList.toggle("active", element.dataset.tab === this._activeTab);
    }
  }

  static #onToggleEditMode() {
    if (!this.isEditable) return;
    this._editMode = !this._editMode;
    this.render();
  }

  static #onOpenWorldConfig() {
    if (!game.user?.isGM) return;
    const menu = game.settings.menus.get(`${SYSTEM_ID}.worldConfig`);
    if (menu?.type) new menu.type().render({ force: true });
  }

  static #onEditPortrait() {
    if (!this.isEditable) return;
    pickImage(this.actor.img, (path) => this.actor.update({ img: path }));
  }

  static async #onRoll(event, target) {
    const { rollLabel, rollTarget, rollModifier } = target.dataset;
    await promptRollD100({
      actor: this.actor,
      label: rollLabel,
      target: Number(rollTarget),
      modifier: Number(rollModifier ?? 0),
      skipDialog: event.shiftKey
    });
  }

  static async #onEditModifier(_event, target) {
    if (!this.isEditable) return;
    const { rollGroup, rollKey, rollLabel, rollModifier } = target.dataset;
    if (!rollGroup || !rollKey) return;
    const modifier = await promptRollModifier({ label: rollLabel, current: rollModifier });
    if (modifier === null || modifier === undefined) return;
    await this.actor.update({ [`system.rollModifiers.${rollGroup}.${rollKey}`]: modifier });
  }

  static async #onCreateSpecialSkill() {
    if (!this.isEditable) return;
    const entry = await promptSpecialSkill();
    if (!entry) return;
    const skills = foundry.utils.deepClone(this.actor.system.specialSkills ?? []);
    skills.push(entry);
    await this.actor.update({ "system.specialSkills": skills });
  }

  static async #onEditSpecialSkill(_event, target) {
    if (!this.isEditable) return;
    const skill = (this.actor.system.specialSkills ?? []).find((entry) => entry.id === target.dataset.skillId);
    if (!skill) return;
    const entry = await promptSpecialSkill(skill);
    if (entry) await this.#updateSpecialSkill(skill.id, entry);
  }

  static async #onDeleteSpecialSkill(_event, target) {
    if (!this.isEditable) return;
    const id = target.dataset.skillId;
    const skill = (this.actor.system.specialSkills ?? []).find((entry) => entry.id === id);
    if (!skill || !(await confirmDelete(skill.name))) return;
    const skills = (this.actor.system.specialSkills ?? []).filter((entry) => entry.id !== id);
    await this.actor.update({ "system.specialSkills": skills });
  }

  static async #onCreateItem() {
    if (!this.isEditable) return;
    const [item] = await this.actor.createEmbeddedDocuments("Item", [{
      name: localize("HOLYSHEET.Default.Item"),
      type: "equipment",
      img: "icons/svg/item-bag.svg",
      system: { category: getHolySheetWorldConfig().itemCategories?.[0] ?? localize("HOLYSHEET.Default.Misc"), quantity: 1 }
    }]);
    item?.sheet?.render({ force: true });
  }

  static #onOpenItem(_event, target) {
    // Passe par item.sheet : un module (ex. livres immersifs) peut remplacer la fiche.
    this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.sheet?.render({ force: true });
  }

  static async #onDeleteItem(_event, target) {
    if (!this.isEditable) return;
    const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    if (item && (await confirmDelete(item.name))) await item.delete();
  }

  static async #onToggleEquip(_event, target) {
    if (!this.isEditable) return;
    const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    if (item?.system.equipable) await item.update({ "system.equipped": !item.system.equipped });
  }

  static async #onAdjustQuantity(_event, target) {
    if (!this.isEditable) return;
    const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    if (!item) return;
    const delta = Number(target.dataset.delta) || 0;
    await item.update({ "system.quantity": Math.max(0, Number(item.system.quantity ?? 0) + delta) });
  }

  static async #onAdjustCurrency() {
    if (!this.isEditable) return;
    const currencies = this.#prepareCurrencies(getHolySheetWorldConfig().currencies, this.actor.system);
    if (!currencies.length) return ui.notifications.warn(localize("HOLYSHEET.Notify.NoCurrency"));

    const result = await promptCurrencyAdjustment(currencies);
    if (!result) return;
    // Solde relu APRES la fermeture du dialogue : un ajout fait entre-temps
    // (par le MJ par exemple) n'est pas ecrase.
    const fresh = this.#prepareCurrencies(getHolySheetWorldConfig().currencies, this.actor.system);
    const known = new Set(fresh.map((currency) => currency.key));
    if (Object.entries(result.amounts).some(([key, amount]) => amount > 0 && !known.has(key))) {
      ui.notifications.warn(localize("HOLYSHEET.Notify.CurrencyRemoved"));
    }
    const update = getCurrencyAdjustmentUpdate(fresh, result.amounts, result.operation);
    if (!update) return ui.notifications.warn(localize("HOLYSHEET.Notify.InsufficientFunds"));
    await this.actor.update(update);
  }

  static async #onNormalizeCurrency() {
    if (!this.isEditable) return;
    const currencies = this.#prepareCurrencies(getHolySheetWorldConfig().currencies, this.actor.system);
    const update = getCurrencyNormalizeUpdate(currencies);
    if (!Object.keys(update).length) return ui.notifications.info(localize("HOLYSHEET.Notify.NothingToConvert"));
    await this.actor.update(update);
  }

  static async #onToggleState(_event, target) {
    if (!this.isEditable) return;
    const key = target.dataset.stateKey;
    if (!key) return;
    const current = Boolean(this.actor.system.customStates?.[key]?.checked);
    await this.actor.update({ [`system.customStates.${key}.checked`]: !current });
  }
}

/* -------------------------------------------------------------------------- */

function getNameSize(name) {
  const length = String(name ?? "").length;
  if (length > 42) return "tiny";
  if (length > 30) return "long";
  if (length > 20) return "medium";
  return "short";
}

function preparePortrait(system) {
  const x = clampNumber(system.portrait?.x, 0, 100, 50);
  const y = clampNumber(system.portrait?.y, 0, 100, 35);
  const scale = clampNumber(system.portrait?.scale, 1, 2.5, 1);
  const translateX = (50 - x) * (scale - 1);
  const translateY = (50 - y) * (scale - 1);
  return {
    x,
    y,
    scale,
    style: `object-position: ${x}% ${y}%; transform: translate(${translateX}%, ${translateY}%) scale(${scale});`
  };
}

function formatModifier(modifier) {
  if (!modifier) return "";
  return modifier > 0 ? `+${modifier}` : String(modifier);
}

function formatItemPrice(system, currencies = []) {
  const prices = system.prices ?? {};
  const parts = currencies
    .map((currency) => {
      const amount = Number(prices[currency.key]?.amount ?? 0);
      return amount > 0 ? `${amount} ${currency.label}` : "";
    })
    .filter(Boolean);
  if (parts.length) return parts.join(", ");
  return typeof system.price === "string" ? system.price : "";
}
