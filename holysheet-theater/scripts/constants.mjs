/**
 * HolySheet Theater — constantes partagées.
 */

export const MODULE_ID = "holysheet-theater";
export const SOCKET = `module.${MODULE_ID}`;

/** Type de donnée glissée depuis la fenêtre Théâtre vers le plateau. */
export const DRAG_TYPE = "HolySheetTheater";

/** Nom de la catégorie ajoutée dans la barre d'outils de gauche. */
export const EFFECTS_CONTROL = "hst-effects";

/** Catégorie « Théâtre » (mode déplacement / redimensionnement). */
export const THEATER_CONTROL = "hst-theater";

/**
 * Liste FIXE des expressions (validée par l'utilisateur le 15 déc. 2026).
 * L'ordre est celui de la roue (Neutre en haut, puis sens horaire).
 * Seule « neutral » est obligatoire : une expression sans image retombe sur Neutre.
 */
export const EXPRESSIONS = [
  { id: "neutral", icon: "fa-face-meh" },
  { id: "smiling", icon: "fa-face-smile" },
  { id: "sad", icon: "fa-face-sad-tear" },
  { id: "angry", icon: "fa-face-angry" },
  { id: "shocked", icon: "fa-face-surprise" },
  { id: "scared", icon: "fa-face-grimace" },
  { id: "pensive", icon: "fa-face-meh-blank" },
  { id: "asleep", icon: "fa-face-tired" }
];

export const localize = (key) => game.i18n.localize(key);
export const format = (key, data) => game.i18n.format(key, data);
export const exprLabel = (id) => localize(`HST.Expr.${id}`);

/** Variante de base d'un élément de scène (obligatoire, non supprimable). */
export const BASE_VARIANT = "normal";

/**
 * Vrai quand le MJ est dans la catégorie « Théâtre » de la barre de gauche
 * (mode édition : déplacer, redimensionner, ordre d'affichage). Ici plutôt
 * que dans mover.mjs pour éviter un import circulaire avec interaction.mjs.
 */
export function isMoveMode() {
  return Boolean(game.user?.isGM && ui.controls?.control?.name === THEATER_CONTROL);
}
