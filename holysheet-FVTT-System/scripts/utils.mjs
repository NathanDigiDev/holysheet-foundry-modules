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
// Du HTML enregistre par un editeur contient toujours une balise fermante
// (</p>, </details>...) ou une balise vide (<br>, <hr>, <img>). Un texte brut
// comme « Temoin <anonyme> » ou « Grade <b> » n'en a pas et reste du texte.
const HTML_TAG = /<\/[a-z][a-z0-9-]*\s*>|<(br|hr|img)\b[^>]*>/i;

export function plainTextToHTML(value) {
  const text = String(value ?? "");
  if (!text.trim()) return "";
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

/**
 * L'editeur riche recoit la version HTML d'une ancienne description en texte
 * brut. Sans precaution, la modification de N'IMPORTE QUEL autre champ
 * renverrait cette version HTML et convertirait definitivement le texte.
 * On retire donc des donnees soumises un champ riche reste identique a sa
 * conversion d'affichage : il n'est ecrit que si l'utilisateur l'a modifie.
 */
export function dropUntouchedRichText(submitData, document, paths) {
  for (const path of paths) {
    // Donnees imbriquees ({system: {description}}) ou a plat ({"system.description"}).
    const flat = Object.hasOwn(submitData, path);
    const submitted = flat ? submitData[path] : foundry.utils.getProperty(submitData, path);
    if (submitted === undefined) continue;
    const stored = foundry.utils.getProperty(document, path);
    if (submitted === stored || submitted === plainTextToHTML(stored)) {
      if (flat) delete submitData[path];
      else foundry.utils.deleteProperty(submitData, path);
    }
  }
  return submitData;
}
