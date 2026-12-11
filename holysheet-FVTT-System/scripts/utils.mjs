/** Petits utilitaires partages par les fiches, les dialogues et les jets. */

export function escapeHTML(value) {
  return foundry.utils.escapeHTML(String(value ?? ""));
}

export function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

export function localize(key, data) {
  return data ? game.i18n.format(key, data) : game.i18n.localize(key);
}

/**
 * Les descriptions de la 0.2.x etaient saisies dans un simple textarea :
 * texte brut avec des retours a la ligne. L'editeur riche attend du HTML.
 * On convertit A L'AFFICHAGE seulement (aucune ecriture en base) : la valeur
 * stockee ne change que lorsque le joueur enregistre depuis l'editeur.
 */
const HTML_TAG = /<\/?(p|div|br|span|strong|em|b|i|u|s|h[1-6]|ul|ol|li|table|thead|tbody|tr|td|th|blockquote|section|img|a|hr|figure|code|pre|secret)(\s[^>]*)?\/?>/i;

export function plainTextToHTML(value) {
  const text = String(value ?? "");
  if (!text.trim()) return "";
  // Seules de vraies balises HTML comptent : un texte comme « Temoin <anonyme> »
  // reste du texte brut (sinon il disparaitrait a la sauvegarde).
  if (HTML_TAG.test(text)) return text;
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHTML(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export async function enrichHTML(value, document) {
  const TextEditor = foundry.applications.ux.TextEditor.implementation;
  return TextEditor.enrichHTML(plainTextToHTML(value), {
    secrets: document?.isOwner ?? false,
    relativeTo: document
  });
}

export function renderTemplate(path, data) {
  return foundry.applications.handlebars.renderTemplate(path, data);
}

/** Ouvre le selecteur de fichiers v14 (classe surchargeable via `.implementation`). */
export function pickImage(current, callback) {
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  return new FilePicker({ type: "image", current, callback }).render({ force: true });
}
