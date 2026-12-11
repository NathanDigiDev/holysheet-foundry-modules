import { clampPercent, getHolySheetWorldConfig, normalizeConfigKey, SYSTEM_ID } from "../config.mjs";
import { localize, pickImage } from "../utils.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Libelles des interrupteurs de modules de fiche (cle de reglage -> cle i18n). */
const MODULE_TOGGLES = [
  ["biography", "HOLYSHEET.Module.Biography"],
  ["skillsTab", "HOLYSHEET.Module.SkillsTab"],
  ["inventoryTab", "HOLYSHEET.Module.InventoryTab"],
  ["aptitudes", "HOLYSHEET.Module.Aptitudes"],
  ["commonSkills", "HOLYSHEET.Module.CommonSkills"],
  ["specialSkills", "HOLYSHEET.Module.SpecialSkills"],
  ["resources", "HOLYSHEET.Module.Resources"],
  ["armor", "HOLYSHEET.Module.Armor"],
  ["customStates", "HOLYSHEET.Module.CustomStates"],
  ["inventory", "HOLYSHEET.Module.Inventory"],
  ["currency", "HOLYSHEET.Module.Currency"],
  ["level", "HOLYSHEET.Module.Level"],
  ["archetype", "HOLYSHEET.Module.Archetype"],
  ["origin", "HOLYSHEET.Module.Origin"]
];

/** Champs qui changent la structure affichee : on redessine apres enregistrement. */
const STRUCTURAL_FIELDS = new Set(["type", "equivalentTo"]);

/**
 * Configuration du monde HolySheet (MJ uniquement).
 * Avant la 0.3.0, ces reglages vivaient dans un onglet de CHAQUE fiche
 * personnage. Ils ont maintenant leur propre fenetre, ouverte depuis les
 * Parametres du jeu ou depuis l'en-tete d'une fiche. Les reglages ecrits sont
 * exactement les memes (memes cles, meme format) que la 0.2.x.
 */
export class HolySheetWorldConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "holysheet-world-config",
    classes: ["holysheet", "hs-theme-cuir", "hs-world-config"],
    tag: "div",
    window: { title: "HOLYSHEET.Config.MenuName", icon: "fa-solid fa-sliders", resizable: true },
    position: { width: 720, height: 680 },
    actions: {
      hsTab: HolySheetWorldConfig.#onTab,
      addEntry: HolySheetWorldConfig.#onAddEntry,
      deleteEntry: HolySheetWorldConfig.#onDeleteEntry,
      pickIcon: HolySheetWorldConfig.#onPickIcon
    }
  };

  static PARTS = {
    body: { template: `systems/${SYSTEM_ID}/templates/apps/world-config.hbs`, scrollable: [".hs-config-body"] }
  };

  _activeTab = "modules";

  /**
   * File d'attente des ecritures : renommer puis cliquer aussitot sur « + »
   * declenche deux ecritures ; sans file, la seconde (partie d'une copie
   * perimee) ecraserait la premiere. Chaque operation relit la config a jour.
   */
  #queue = Promise.resolve();

  #enqueue(operation) {
    this.#queue = this.#queue.then(operation).catch((error) => {
      console.error("HolySheet | Configuration", error);
      ui.notifications.error(localize("HOLYSHEET.Notify.ConfigSaveFailed"));
    });
    return this.#queue;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const world = getHolySheetWorldConfig();
    const tabs = [
      ["modules", "fa-solid fa-toggle-on", "HOLYSHEET.Config.TabModules"],
      ["aptitudes", "fa-solid fa-dumbbell", "HOLYSHEET.Label.Aptitudes"],
      ["commonSkills", "fa-solid fa-list-check", "HOLYSHEET.Label.CommonSkills"],
      ["itemCategories", "fa-solid fa-boxes-stacked", "HOLYSHEET.Config.InventoryCategories"],
      ["customStates", "fa-solid fa-heart-pulse", "HOLYSHEET.Label.States"],
      ["currencies", "fa-solid fa-coins", "HOLYSHEET.Label.Currencies"]
    ];

    return Object.assign(context, {
      tabs: tabs.map(([id, icon, label]) => ({ id, icon, label, active: id === this._activeTab })),
      active: Object.fromEntries(tabs.map(([id]) => [id, id === this._activeTab])),
      moduleToggles: MODULE_TOGGLES.map(([key, label]) => ({
        key,
        label,
        // "level" est desactive par defaut, tous les autres actives par defaut.
        enabled: key === "level" ? world.sheetModules[key] === true : world.sheetModules[key] !== false
      })),
      aptitudes: world.aptitudes,
      commonSkills: world.commonSkills,
      itemCategories: world.itemCategories,
      customStates: world.customStates.map((state) => ({
        ...state,
        icon: state.icon || "icons/svg/aura.svg",
        color: state.color || "#d8b55f",
        isCheckbox: state.type === "checkbox",
        value: state.value ?? 0,
        max: state.max ?? 10
      })),
      currencies: world.currencies.map((currency) => ({
        ...currency,
        rate: Number(currency.rate ?? 0),
        relationChoices: world.currencies
          .filter((candidate) => candidate.key !== currency.key)
          .map((candidate) => ({ key: candidate.key, label: candidate.label, selected: candidate.key === currency.equivalentTo }))
      }))
    });
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // Un seul ecouteur delegue, pose une fois (l'element racine survit aux re-rendus) : chaque champ porte data-setting / data-index / data-field.
    this.element.addEventListener("change", (event) => this.#onFieldChange(event));
  }

  async #save(setting, value, { rerender = false } = {}) {
    await game.settings.set(SYSTEM_ID, setting, value);
    if (rerender) this.render();
  }

  #onFieldChange(event) {
    const input = event.target.closest("[data-setting]");
    if (!input) return;
    const snapshot = { dataset: { ...input.dataset }, value: input.value, checked: input.checked };
    return this.#enqueue(() => this.#applyFieldChange(snapshot));
  }

  async #applyFieldChange(input) {
    const { setting, field } = input.dataset;
    const world = getHolySheetWorldConfig();

    if (setting === "sheetModules") {
      world.sheetModules[field] = input.checked;
      return this.#save(setting, world.sheetModules);
    }

    if (setting === "itemCategories") {
      // Les categories n'ont pas de cle : on cible par nom d'origine + position.
      const index = findCategoryIndex(world.itemCategories, input.dataset);
      if (index < 0) return;
      world.itemCategories[index] = String(input.value || localize("HOLYSHEET.Default.Category")).trim();
      // Re-rendu : data-original doit suivre le nouveau nom (doublons, suppression juste apres).
      return this.#save(setting, world.itemCategories, { rerender: true });
    }

    const entries = world[setting];
    const entry = findEntry(entries, input.dataset);
    if (!entry || !field) return;

    let value = input.value;
    if (field === "value" && setting !== "customStates") value = clampPercent(value);
    else if (["value", "max"].includes(field)) value = Number(value) || 0;
    else if (field === "rate") value = Math.max(0, Number(value) || 0);
    entry[field] = value;

    return this.#save(setting, entries, { rerender: STRUCTURAL_FIELDS.has(field) || field === "label" && setting === "currencies" });
  }

  static #onTab(_event, target) {
    this._activeTab = target.dataset.tab;
    this.render();
  }

  static #onAddEntry(_event, target) {
    const setting = target.dataset.setting;
    return this.#enqueue(() => this.#addEntry(setting));
  }

  async #addEntry(setting) {
    const world = getHolySheetWorldConfig();
    const entries = world[setting];
    if (!Array.isArray(entries)) return;

    switch (setting) {
      case "aptitudes":
      case "commonSkills": {
        const isAptitude = setting === "aptitudes";
        const max = isAptitude ? 10 : 100;
        if (entries.length >= max) return ui.notifications.warn(localize("HOLYSHEET.Notify.MaxEntries", { max }));
        const label = localize(isAptitude ? "HOLYSHEET.Default.Aptitude" : "HOLYSHEET.Default.Skill");
        entries.push({
          key: normalizeConfigKey(`${label}-${foundry.utils.randomID(4)}`, isAptitude ? "aptitude" : "competence"),
          label,
          abbreviation: isAptitude ? "NEW" : "",
          value: 30,
          description: ""
        });
        break;
      }
      case "itemCategories":
        entries.push(localize("HOLYSHEET.Default.Category"));
        break;
      case "customStates": {
        const name = localize("HOLYSHEET.Default.State");
        entries.push({
          key: normalizeConfigKey(`${name}-${foundry.utils.randomID(4)}`, "etat"),
          name,
          icon: "icons/svg/aura.svg",
          color: "#d8b55f",
          description: "",
          type: "gauge",
          value: 0,
          max: 10
        });
        break;
      }
      case "currencies": {
        const label = localize("HOLYSHEET.Default.Currency");
        entries.push({
          key: normalizeConfigKey(`${label}-${foundry.utils.randomID(4)}`, "monnaie"),
          label,
          icon: "icons/commodities/currency/coins-assorted-mix-copper.webp",
          amount: 0,
          equivalentTo: "",
          rate: 0
        });
        break;
      }
      default:
        return;
    }
    await this.#save(setting, entries, { rerender: true });
  }

  static #onDeleteEntry(_event, target) {
    const dataset = { ...target.dataset };
    return this.#enqueue(() => this.#deleteEntry(dataset));
  }

  async #deleteEntry(dataset) {
    const setting = dataset.setting;
    const entries = getHolySheetWorldConfig()[setting];
    if (!Array.isArray(entries)) return;
    // Cible par cle stable (pas par position : un autre MJ a pu reordonner la liste).
    const index = dataset.key
      ? entries.findIndex((entry) => entry?.key === dataset.key)
      : setting === "itemCategories" ? findCategoryIndex(entries, dataset) : Number(dataset.index);
    if (!(index in entries)) return;

    // Il faut garder au moins une entree, sauf pour les etats (liste vide autorisee).
    if (setting !== "customStates" && entries.length <= 1) {
      return ui.notifications.warn(localize("HOLYSHEET.Notify.KeepOne"));
    }

    // NB : supprimer une aptitude/competence/monnaie de la liste ne touche pas
    // aux valeurs stockees sur les acteurs ; la recreer avec la meme cle les retrouve.
    const [removed] = entries.splice(index, 1);
    if (setting === "currencies") {
      for (const currency of entries) {
        if (currency.equivalentTo === removed?.key) currency.equivalentTo = "";
      }
    }
    await this.#save(setting, entries, { rerender: true });
  }

  static #onPickIcon(_event, target) {
    const dataset = { ...target.dataset };
    const entry = findEntry(getHolySheetWorldConfig()[dataset.setting], dataset);
    if (!entry) return;

    pickImage(entry.icon, (path) => this.#enqueue(async () => {
      const fresh = getHolySheetWorldConfig()[dataset.setting];
      const current = findEntry(fresh, dataset);
      if (!current) return;
      current.icon = path;
      await this.#save(dataset.setting, fresh, { rerender: true });
    }));
  }
}

/** Retrouve une entree par sa cle stable (data-key), sinon par sa position. */
function findEntry(entries, dataset) {
  if (!Array.isArray(entries)) return null;
  if (dataset.key) return entries.find((entry) => entry?.key === dataset.key) ?? null;
  return entries[Number(dataset.index)] ?? null;
}

function findCategoryIndex(categories, dataset) {
  const index = Number(dataset.index);
  if (dataset.original === undefined) return index in categories ? index : -1;
  if (categories[index] === dataset.original) return index;
  return categories.indexOf(dataset.original);
}
