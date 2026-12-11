/**
 * Logique pure du module : aucune dépendance à Foundry, pour pouvoir être
 * testée sous Node (`npm test`). Tout ce qui touche aux documents, aux fichiers
 * ou au DOM vit ailleurs.
 */

export const MODULE_ID = "holysheet-immersive-books";
export const FLAG_KEY = "readable";
export const SHEET_ID = `${MODULE_ID}.ReadableItemSheet`;

/**
 * Formats d'un écrit : ratio d'UNE page (largeur / hauteur). « auto » suit la
 * première image, idéal pour une note d'une seule page.
 */
export const FORMATS = {
  auto: null,
  grimoire: { width: 2, height: 3 },
  carnet: { width: 3, height: 4 },
  atlas: { width: 4, height: 3 },
  codex: { width: 1, height: 1 }
};

/** Ratio par défaut tant qu'on ne connaît pas la première image. */
export const DEFAULT_RATIO = 0.75;

/** Hauteur de page par défaut (px) à la première ouverture. */
export const DEFAULT_PAGE_HEIGHT = 640;
export const MIN_PAGE_HEIGHT = 220;

/**
 * Remet d'aplomb des données venues d'un flag (anciennes, incomplètes ou
 * modifiées à la main) pour que le reste du code n'ait jamais à se méfier.
 * Il n'y a plus qu'un type d'écrit : une seule page = une note.
 */
export function normalizeReadable(raw) {
  if (!raw || typeof raw !== "object") return null;
  const format = raw.format in FORMATS ? raw.format : "auto";
  const pages = Array.isArray(raw.pages)
    ? raw.pages
      .filter(page => page && typeof page.src === "string" && page.src)
      .map(page => ({ src: page.src, name: typeof page.name === "string" ? page.name : "" }))
    : [];
  const ratio = Number(raw.ratio);
  return {
    format,
    ratio: Number.isFinite(ratio) && ratio > 0 ? ratio : null,
    cover: raw.cover !== false,
    back: raw.back !== false,
    pages
  };
}

export function createReadable() {
  return normalizeReadable({ format: "auto", cover: true, back: true, pages: [] });
}

/** Ratio (largeur / hauteur) d'une page de l'écrit. */
export function pageRatio(data) {
  const format = FORMATS[data?.format];
  if (format) return format.width / format.height;
  return data?.ratio ?? DEFAULT_RATIO;
}

/**
 * Rôle de chaque image d'un livre. Avec une seule image, la couverture
 * l'emporte sur la 4e de couverture.
 */
export function bookRoles(data) {
  const count = data.pages.length;
  return data.pages.map((_page, index) => {
    if (data.cover && index === 0) return "cover";
    if (data.back && index === count - 1 && !(data.cover && count === 1)) return "back";
    return "interior";
  });
}

/**
 * Découpe l'écrit en « vues » : ce qu'on voit à l'écran à un instant donné.
 * - Double page : couverture seule, intérieur par paires, 4e seule.
 * - Page simple (fenêtre étroite) : une page par vue.
 * Une page vide de la paire est `null`. Une seule image = une seule vue (note).
 */
export function buildViews(data, { single = false } = {}) {
  if (!data || !data.pages.length) return [];
  const roles = bookRoles(data);
  if (single) {
    return data.pages.map((page, index) => ({ kind: roles[index] === "interior" ? "single" : roles[index], pages: [page] }));
  }
  const views = [];
  let pending = [];
  const flush = () => {
    if (!pending.length) return;
    views.push({ kind: "spread", pages: [pending[0], pending[1] ?? null] });
    pending = [];
  };
  data.pages.forEach((page, index) => {
    const role = roles[index];
    if (role === "cover" || role === "back") {
      flush();
      views.push({ kind: role, pages: [page] });
      return;
    }
    pending.push(page);
    if (pending.length === 2) flush();
  });
  flush();
  return views;
}

/** Vrai si l'écrit s'ouvre un jour en double page (sinon : note, recto-verso). */
export function hasSpread(data) {
  return buildViews(data).some(view => view.kind === "spread");
}

/** Ratio de la fenêtre : deux pages côte à côte si l'écrit a des doubles pages. */
export function windowRatio(data, { single = false } = {}) {
  const ratio = pageRatio(data);
  return !single && hasSpread(data) ? ratio * 2 : ratio;
}

/**
 * Taille de fenêtre à ratio verrouillé, bornée à l'écran disponible.
 * `pageHeight` est la grandeur mémorisée par joueur.
 */
export function fitWindow({ ratio, pageHeight, viewportWidth, viewportHeight, margin = 0.94 }) {
  const maxHeight = Math.max(MIN_PAGE_HEIGHT, viewportHeight * margin);
  const maxWidth = Math.max(MIN_PAGE_HEIGHT * ratio, viewportWidth * margin);
  let height = Math.max(MIN_PAGE_HEIGHT, Math.min(pageHeight || DEFAULT_PAGE_HEIGHT, maxHeight));
  let width = height * ratio;
  if (width > maxWidth) {
    width = maxWidth;
    height = width / ratio;
  }
  return { width: Math.round(width), height: Math.round(height) };
}

/** Tri « naturel » : 2.webp avant 10.webp, insensible à la casse. */
export function naturalCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export function sortByName(items, getName = item => item.name) {
  return [...items].sort((a, b) => naturalCompare(getName(a), getName(b)));
}

export const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "avif", "gif"];

export function fileExtension(name) {
  const match = /\.([a-z0-9]+)$/i.exec(String(name));
  return match ? match[1].toLowerCase() : "";
}

export function isImageName(name) {
  return IMAGE_EXTENSIONS.includes(fileExtension(name));
}

export function isPdfName(name) {
  return fileExtension(name) === "pdf";
}

/**
 * Nom de fichier sûr pour le serveur Foundry, avec un suffixe unique :
 * remplacer une image par une autre du même nom ne doit pas servir
 * l'ancienne depuis le cache du navigateur.
 */
export function storageFileName(name, suffix, extension = null) {
  const ext = extension ?? (fileExtension(name) || "webp");
  const base = String(name).replace(/\.[^.]+$/, "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 60) || "page";
  return `${base}-${suffix}.${ext}`;
}

/** Déplace un élément d'un tableau (glisser-déposer de l'assistant). */
export function moveItem(list, from, to) {
  const copy = [...list];
  if (from < 0 || from >= copy.length) return copy;
  const [item] = copy.splice(from, 1);
  copy.splice(Math.max(0, Math.min(to, copy.length)), 0, item);
  return copy;
}

/** Nom affiché d'une page à partir de son chemin. */
export function displayName(page) {
  if (page.name) return page.name;
  return decodeURIComponent(String(page.src).split("/").pop() ?? "");
}
