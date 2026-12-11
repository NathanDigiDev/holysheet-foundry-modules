/**
 * Fichiers de l'écrit : envoi des images sur le serveur Foundry et découpe
 * d'un PDF en une image par page.
 */
import { MODULE_ID, storageFileName } from "./model.mjs";

const SOURCE = "data";

function picker() {
  return foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
}

/** Dossier d'un objet : worlds/<monde>/holysheet-books/<idObjet>. */
export function itemFolder(item) {
  return `worlds/${game.world.id}/holysheet-books/${item.id}`;
}

export function canUpload() {
  return game.user.can("FILES_UPLOAD");
}

/** `browse` échoue si le dossier n'existe pas : on le crée alors. */
async function ensureDirectory(path) {
  const FP = picker();
  try {
    await FP.browse(SOURCE, path);
  } catch (_error) {
    await FP.createDirectory(SOURCE, path, {}, { notify: false });
  }
}

async function ensureItemFolder(item) {
  await ensureDirectory(`worlds/${game.world.id}/holysheet-books`);
  await ensureDirectory(itemFolder(item));
}

function uniqueSuffix() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/**
 * Envoie une image et renvoie la page correspondante ({ src, name }).
 * `name` garde le nom d'origine, pour l'afficher dans l'assistant.
 */
export async function uploadImage(item, file, { name = file.name, extension = null } = {}) {
  await ensureItemFolder(item);
  const fileName = storageFileName(name, uniqueSuffix(), extension);
  const renamed = new File([file], fileName, { type: file.type });
  const result = await picker().upload(SOURCE, itemFolder(item), renamed, {}, { notify: false });
  const src = result?.path ?? `${itemFolder(item)}/${fileName}`;
  return { src, name };
}

/** Mesure largeur / hauteur d'une image (pour le ratio d'un parchemin). */
export function measureRatio(src) {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image.naturalHeight ? image.naturalWidth / image.naturalHeight : null);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/* ---- PDF ------------------------------------------------------------------ */

/*
 * Foundry embarque pdf.js pour ses pages de journal PDF. Son chemin a changé
 * selon les versions (UMD .js en v11/v12, module .mjs ensuite) : on essaie les
 * chemins connus, puis on se replie sur la version publiée sur jsDelivr.
 */
const PDFJS_CANDIDATES = [
  { lib: "scripts/pdfjs/build/pdf.mjs", worker: "scripts/pdfjs/build/pdf.worker.mjs" },
  { lib: "scripts/pdfjs/build/pdf.min.mjs", worker: "scripts/pdfjs/build/pdf.worker.min.mjs" },
  {
    lib: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs",
    worker: "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs"
  }
];

let pdfjsPromise = null;

function absolute(path) {
  if (/^https?:/.test(path)) return path;
  const route = foundry.utils.getRoute?.(path) ?? `/${path}`;
  return new URL(route, window.location.origin).href;
}

async function loadPdfJs() {
  if (globalThis.pdfjsLib?.getDocument) return globalThis.pdfjsLib;
  for (const candidate of PDFJS_CANDIDATES) {
    try {
      const lib = await import(absolute(candidate.lib));
      const pdfjs = lib?.getDocument ? lib : lib?.default;
      if (!pdfjs?.getDocument) continue;
      pdfjs.GlobalWorkerOptions.workerSrc = absolute(candidate.worker);
      return pdfjs;
    } catch (error) {
      console.debug(`${MODULE_ID} | pdf.js absent de ${candidate.lib}`, error);
    }
  }
  throw new Error("pdf.js introuvable");
}

/** Largeur cible d'une page rasterisée : nette même en grand, sans peser trop. */
const PDF_TARGET_WIDTH = 1600;

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("toBlob"))), "image/webp", 0.86);
  });
}

/**
 * Découpe un PDF en images WebP et les envoie. `onProgress(done, total)` est
 * appelé après chaque page.
 */
export async function importPdf(item, file, onProgress = () => {}) {
  pdfjsPromise ??= loadPdfJs().catch(error => {
    pdfjsPromise = null;
    throw error;
  });
  const pdfjs = await pdfjsPromise;
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const base = file.name.replace(/\.pdf$/i, "");
  const pages = [];
  try {
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const unscaled = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PDF_TARGET_WIDTH / unscaled.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      const blob = await canvasToBlob(canvas);
      page.cleanup();
      const name = `${base}-${String(number).padStart(3, "0")}.webp`;
      pages.push(await uploadImage(item, new File([blob], name, { type: "image/webp" }), { name, extension: "webp" }));
      onProgress(number, pdf.numPages);
    }
  } finally {
    await pdf.destroy();
  }
  return pages;
}
