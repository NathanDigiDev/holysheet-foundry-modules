import test from "node:test";
import assert from "node:assert/strict";
import {
  buildViews, bookRoles, createReadable, fitWindow, moveItem, normalizeReadable,
  hasSpread, pageRatio, sortByName, storageFileName, windowRatio, isImageName, isPdfName
} from "../scripts/model.mjs";

const pages = count => Array.from({ length: count }, (_v, i) => ({ src: `p${i + 1}.webp`, name: `p${i + 1}.webp` }));
const book = (count, extra = {}) => normalizeReadable({ format: "grimoire", pages: pages(count), ...extra });

test("un livre avec couverture et 4e : couverture seule, doubles pages, 4e seule", () => {
  const views = buildViews(book(6));
  assert.deepEqual(views.map(v => v.kind), ["cover", "spread", "spread", "back"]);
  assert.deepEqual(views[1].pages.map(p => p.src), ["p2.webp", "p3.webp"]);
});

test("un nombre impair de pages intérieures laisse une page vide à droite", () => {
  const views = buildViews(book(5));
  assert.deepEqual(views.map(v => v.kind), ["cover", "spread", "spread", "back"]);
  assert.equal(views[2].pages[1], null);
});

test("sans couverture ni 4e, tout est en doubles pages", () => {
  const views = buildViews(book(4, { cover: false, back: false }));
  assert.deepEqual(views.map(v => v.kind), ["spread", "spread"]);
});

test("une seule image avec couverture et 4e devient la couverture", () => {
  assert.deepEqual(bookRoles(book(1)), ["cover"]);
  assert.deepEqual(buildViews(book(1)).map(v => v.kind), ["cover"]);
});

test("le mode page simple donne une vue par page", () => {
  const views = buildViews(book(5), { single: true });
  assert.deepEqual(views.map(v => v.kind), ["cover", "single", "single", "single", "back"]);
});

test("une seule page fait une note : une vue, fenêtre à une page", () => {
  const note = normalizeReadable({ format: "auto", ratio: 0.5, pages: pages(1) });
  assert.equal(buildViews(note).length, 1);
  assert.equal(hasSpread(note), false);
  assert.equal(windowRatio(note), 0.5);
});

test("deux pages avec couverture et 4e : recto puis verso, sans double page", () => {
  const sheet = book(2);
  assert.deepEqual(buildViews(sheet).map(v => v.kind), ["cover", "back"]);
  assert.equal(windowRatio(sheet), 2 / 3);
});

test("le format libre suit le ratio de l'image, sinon 3:4", () => {
  assert.equal(pageRatio(normalizeReadable({ format: "auto", ratio: 1.5, pages: [] })), 1.5);
  assert.equal(pageRatio(normalizeReadable({ format: "auto", pages: [] })), 0.75);
});

test("les formats donnent le bon ratio, doublé pour un livre ouvert", () => {
  const atlas = normalizeReadable({ format: "atlas", pages: pages(4) });
  assert.equal(pageRatio(atlas), 4 / 3);
  assert.equal(windowRatio(atlas), 8 / 3);
  assert.equal(windowRatio(atlas, { single: true }), 4 / 3);
});

test("des données abîmées sont normalisées", () => {
  assert.equal(normalizeReadable(null), null);
  const data = normalizeReadable({ format: "???", ratio: -2, pages: [{ src: "" }, { src: "a.png" }, null] });
  assert.equal(data.format, "auto");
  assert.equal(data.ratio, null);
  assert.equal(data.pages.length, 1);
  assert.equal(createReadable().format, "auto");
});

test("le tri naturel range 2 avant 10", () => {
  const sorted = sortByName([{ name: "10.webp" }, { name: "2.webp" }, { name: "01.webp" }]);
  assert.deepEqual(sorted.map(f => f.name), ["01.webp", "2.webp", "10.webp"]);
});

test("la taille de fenêtre garde le ratio et tient dans l'écran", () => {
  const size = fitWindow({ ratio: 4 / 3, pageHeight: 900, viewportWidth: 1000, viewportHeight: 800 });
  assert.ok(size.width <= 940);
  assert.ok(Math.abs(size.width / size.height - 4 / 3) < 0.01);
  const small = fitWindow({ ratio: 1, pageHeight: 10, viewportWidth: 1920, viewportHeight: 1080 });
  assert.equal(small.height, 220);
});

test("noms de fichiers de stockage sûrs et uniques", () => {
  assert.equal(storageFileName("Page Été #1.PNG", "abc"), "Page-Ete-1-abc.png");
  assert.equal(storageFileName("doc.pdf", "x", "webp"), "doc-x.webp");
  assert.ok(isImageName("a.AVIF"));
  assert.ok(isPdfName("b.pdf"));
  assert.ok(!isImageName("c.txt"));
});

test("moveItem déplace un élément", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
});
