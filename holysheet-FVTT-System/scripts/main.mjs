import { registerSettings, SYSTEM_ID } from "./config.mjs";
import { HolySheetCharacterData, HolySheetEquipmentData, HolySheetNpcData } from "./data-models.mjs";
import { HolySheetActor } from "./documents/actor.mjs";
import { HolySheetItem } from "./documents/item.mjs";
import { HolySheetWorldConfig } from "./apps/world-config.mjs";
import { runMigrations } from "./migration.mjs";
import { promptRollD100, rollD100 } from "./rolls.mjs";
import { HolySheetActorSheet } from "./sheets/actor-sheet.mjs";
import { HolySheetItemSheet } from "./sheets/item-sheet.mjs";

const TEMPLATE_ROOT = `systems/${SYSTEM_ID}/templates`;

Hooks.once("init", async () => {
  console.log("HolySheet | Initialisation du systeme");

  registerSettings(HolySheetWorldConfig);

  CONFIG.Actor.documentClass = HolySheetActor;
  CONFIG.Item.documentClass = HolySheetItem;
  Object.assign(CONFIG.Actor.dataModels, { character: HolySheetCharacterData, npc: HolySheetNpcData });
  Object.assign(CONFIG.Item.dataModels, { equipment: HolySheetEquipmentData });

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.unregisterSheet(Actor, "core", foundry.appv1.sheets.ActorSheet);
  DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, HolySheetActorSheet, {
    types: ["character", "npc"],
    makeDefault: true,
    label: "HOLYSHEET.Sheet.ActorLabel"
  });
  DocumentSheetConfig.unregisterSheet(Item, "core", foundry.appv1.sheets.ItemSheet);
  DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, HolySheetItemSheet, {
    types: ["equipment"],
    makeDefault: true,
    label: "HOLYSHEET.Sheet.ItemLabel"
  });

  // API publique minimale pour macros et modules HolySheet.
  game.holysheet = { rollD100, promptRollD100, openWorldConfig: () => new HolySheetWorldConfig().render({ force: true }) };

  // Partials partages par les fiches personnage et PNJ.
  // v14 : loadTemplates vit dans foundry.applications.handlebars (le global est deprecie).
  await foundry.applications.handlebars.loadTemplates([
    `${TEMPLATE_ROOT}/actor/parts/aptitudes.hbs`,
    `${TEMPLATE_ROOT}/actor/parts/vitals.hbs`,
    `${TEMPLATE_ROOT}/actor/parts/states.hbs`,
    `${TEMPLATE_ROOT}/actor/parts/skills.hbs`,
    `${TEMPLATE_ROOT}/actor/parts/inventory.hbs`,
    `${TEMPLATE_ROOT}/actor/parts/currencies.hbs`
  ]);
});

Hooks.once("ready", () => runMigrations());
