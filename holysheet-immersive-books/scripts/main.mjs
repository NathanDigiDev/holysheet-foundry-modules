/**
 * Holysheet Immersive Books (V2) : un objet d'inventaire devient un livre, un
 * parchemin ou une lettre que le joueur feuillette dans un lecteur sans cadre.
 */
import { MODULE_ID } from "./model.mjs";
import { registerSettings } from "./settings.mjs";
import { ReadableItemSheet } from "./reader-sheet.mjs";
import { createWritten, isReadable, openClassicSheet, openWizard, registerIntegrationHooks } from "./integration.mjs";

Hooks.once("init", () => {
  registerSettings();

  /*
   * Feuille enregistrée pour TOUS les types d'objets (aucun `types`), sans
   * être la feuille par défaut. Un objet ne l'utilise que si son flag
   * `core.sheetClass` la désigne : c'est ce que fait l'assistant.
   */
  const DocumentSheetConfig = foundry.applications.apps.DocumentSheetConfig;
  DocumentSheetConfig.registerSheet(Item, MODULE_ID, ReadableItemSheet, {
    label: "IMMERSIVE_BOOKS.SheetLabel",
    makeDefault: false
  });

  foundry.applications.handlebars.loadTemplates([
    `modules/${MODULE_ID}/templates/reader.hbs`,
    `modules/${MODULE_ID}/templates/wizard.hbs`
  ]);

  registerIntegrationHooks();

  game.modules.get(MODULE_ID).api = {
    /** Ouvre le lecteur d'un objet lisible. */
    open: item => item.sheet.render({ force: true }),
    /** Ouvre l'assistant (MJ). */
    configure: item => openWizard(item),
    createWritten,
    isReadable,
    openClassicSheet
  };
});
