export const SYSTEM_ID = "holysheet";

export const HOLYSHEET_DEFAULTS = {
  sheetModules: {
    biography: true,
    skillsTab: true,
    inventoryTab: true,
    aptitudes: true,
    commonSkills: true,
    specialSkills: true,
    resources: true,
    armor: true,
    inventory: true,
    currency: true,
    customStates: true,
    level: true,
    archetype: true,
    origin: true
  },
  aptitudes: [
    {
      key: "intelligence",
      label: "Intelligence",
      abbreviation: "INT",
      value: 30,
      description: "Analyse, savoir, raisonnement"
    },
    {
      key: "charisme",
      label: "Charisme",
      abbreviation: "CHA",
      value: 30,
      description: "Influence, presence sociale"
    },
    {
      key: "endurance",
      label: "Endurance",
      abbreviation: "END",
      value: 30,
      description: "Resistance, souffle, robustesse"
    },
    {
      key: "dexterite",
      label: "Dexterite",
      abbreviation: "DEX",
      value: 30,
      description: "Precision, adresse, coordination"
    },
    {
      key: "force",
      label: "Force",
      abbreviation: "FOR",
      value: 30,
      description: "Puissance physique"
    }
  ],
  commonSkills: [
    { key: "artisanat", label: "Artisanat", value: 30, description: "" },
    { key: "combat-distance", label: "Combat a Distance", value: 30, description: "" },
    { key: "combat-rapproche", label: "Combat rapproche", value: 30, description: "" },
    { key: "courir-sauter", label: "Courir, Sauter", value: 30, description: "" },
    { key: "discretion", label: "Discretion", value: 30, description: "" },
    { key: "intimider", label: "Intimider", value: 30, description: "" },
    { key: "mentir-convaincre", label: "Mentir, convaincre", value: 30, description: "" },
    { key: "perception", label: "Perception", value: 30, description: "" },
    { key: "psychologie", label: "Psychologie", value: 30, description: "" },
    { key: "reflexes", label: "Reflexes", value: 30, description: "" },
    { key: "soigner", label: "Soigner", value: 30, description: "" },
    { key: "survie", label: "Survie", value: 30, description: "" }
  ],
  itemCategories: [
    "Armes",
    "Armure",
    "Bijou",
    "Consommable",
    "Documents",
    "Divers",
    "Ingredient et Materiau",
    "Munition",
    "Potion",
    "Vetement",
    "Invocation et pet"
  ],
  currencies: [
    {
      key: "credits",
      label: "Credits",
      icon: "icons/commodities/currency/coins-assorted-mix-copper.webp",
      amount: 0,
      equivalentTo: "",
      rate: 0
    }
  ],
  customStates: []
};

/**
 * Version du schema de donnees du monde. A incrementer UNIQUEMENT quand une
 * migration est ajoutee dans `migration.mjs`. La 0.3.0 ne change pas la forme
 * des donnees : on pose juste le compteur pour pouvoir migrer proprement plus tard.
 */
export const SCHEMA_VERSION = 1;

/** Cles des reglages monde edites par la fenetre de configuration MJ. */
export const WORLD_CONFIG_KEYS = ["sheetModules", "aptitudes", "commonSkills", "itemCategories", "currencies", "customStates"];

/**
 * Enregistre les reglages du systeme.
 * IMPORTANT : les cles et le format restent ceux de la 0.2.x pour que la
 * campagne existante soit relue telle quelle apres la mise a jour.
 * @param {typeof Application} configApp - fenetre de configuration MJ (registerMenu)
 */
export function registerSettings(configApp) {
  for (const key of WORLD_CONFIG_KEYS) {
    game.settings.register(SYSTEM_ID, key, {
      name: `HolySheet ${key}`,
      scope: "world",
      config: false,
      type: Object,
      default: HOLYSHEET_DEFAULTS[key],
      // Toute fiche ouverte se redessine quand le MJ change la configuration.
      onChange: () => refreshOpenSheets()
    });
  }

  game.settings.register(SYSTEM_ID, "language", {
    name: "HOLYSHEET.Setting.Language",
    hint: "HOLYSHEET.Setting.LanguageHint",
    scope: "client",
    config: true,
    type: String,
    choices: { auto: "HOLYSHEET.Setting.LanguageAuto", fr: "Français", en: "English" },
    default: "auto",
    requiresReload: true
  });

  game.settings.register(SYSTEM_ID, "schemaVersion", {
    name: "HolySheet schemaVersion",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  game.settings.registerMenu(SYSTEM_ID, "worldConfig", {
    name: "HOLYSHEET.Config.MenuName",
    label: "HOLYSHEET.Config.MenuLabel",
    hint: "HOLYSHEET.Config.MenuHint",
    icon: "fa-solid fa-sliders",
    type: configApp,
    restricted: true
  });
}

/** Redessine les fiches HolySheet ouvertes (acteurs et objets). */
export function refreshOpenSheets() {
  for (const app of foundry.applications.instances.values()) {
    if (app.rendered && app.options?.classes?.includes("hs-sheet")) app.render();
  }
}

export function getHolySheetSetting(key) {
  try {
    const saved = foundry.utils.deepClone(game.settings.get(SYSTEM_ID, key));
    const defaults = foundry.utils.deepClone(HOLYSHEET_DEFAULTS[key]);

    if (isPlainObject(defaults) && isPlainObject(saved)) {
      return foundry.utils.mergeObject(defaults, saved, { inplace: false });
    }

    return saved ?? defaults;
  } catch (_error) {
    return foundry.utils.deepClone(HOLYSHEET_DEFAULTS[key]);
  }
}

export function getHolySheetWorldConfig() {
  return {
    sheetModules: getHolySheetSetting("sheetModules"),
    aptitudes: getHolySheetSetting("aptitudes"),
    commonSkills: getHolySheetSetting("commonSkills"),
    itemCategories: getHolySheetSetting("itemCategories"),
    currencies: getHolySheetSetting("currencies"),
    customStates: getHolySheetSetting("customStates")
  };
}

export function clampPercent(value, fallback = 30) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(100, Math.max(1, Math.round(numeric)));
}

export function normalizeConfigKey(value, fallbackPrefix = "entry") {
  const base = String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return base || `${fallbackPrefix}-${foundry.utils.randomID(6)}`;
}

function isPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}
