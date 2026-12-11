import { FLAG_KEY, MODULE_ID, normalizeReadable } from "./model.mjs";

/**
 * Taille du lecteur choisie par chaque joueur, par écrit. Scope `client` :
 * elle reste sur sa machine et ne touche pas aux documents du monde.
 */
export function registerSettings() {
  game.settings.register(MODULE_ID, "readerSizes", {
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });
}

export function savedPageHeight(item) {
  return game.settings.get(MODULE_ID, "readerSizes")?.[item.uuid] ?? null;
}

export async function savePageHeight(item, height) {
  const sizes = { ...(game.settings.get(MODULE_ID, "readerSizes") ?? {}) };
  sizes[item.uuid] = Math.round(height);
  await game.settings.set(MODULE_ID, "readerSizes", sizes);
}

export function getReadable(item) {
  return normalizeReadable(item?.getFlag?.(MODULE_ID, FLAG_KEY));
}

export function localize(key) {
  return game.i18n.localize(`IMMERSIVE_BOOKS.${key}`);
}

export function format(key, data) {
  return game.i18n.format(`IMMERSIVE_BOOKS.${key}`, data);
}
