import { MODULE_ID } from "./model.mjs";

export function localize(key) {
  return game.i18n.localize(`PLAYER_JOURNAL.${key}`);
}

export function format(key, data) {
  return game.i18n.format(`PLAYER_JOURNAL.${key}`, data);
}

/**
 * Réglages. Tout ce qui est propre à un joueur est en scope `client` (sa
 * machine) : position du bouton, tracker affiché ou replié.
 */
export function registerSettings() {
  game.settings.register(MODULE_ID, "showTracker", {
    name: "PLAYER_JOURNAL.Settings.ShowTracker.Name",
    hint: "PLAYER_JOURNAL.Settings.ShowTracker.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => Hooks.callAll(`${MODULE_ID}.refresh`)
  });

  game.settings.register(MODULE_ID, "trackerCollapsed", {
    scope: "client",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "buttonPosition", {
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });

  // Le MJ n'est sollicité qu'une fois pour donner aux joueurs le droit de
  // créer des journaux.
  game.settings.register(MODULE_ID, "permissionPromptDone", {
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });
}
