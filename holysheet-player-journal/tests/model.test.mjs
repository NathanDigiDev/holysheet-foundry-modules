import test from "node:test";
import assert from "node:assert/strict";
import {
  KIND, OWNERSHIP, canManageVisibility, clampPosition, groupEntries, groupQuests, knownCategories,
  nextSort, normalizeData, normalizeTasks, ownershipMatches, progress, visibilityToOwnership
} from "../scripts/model.mjs";

const quest = (name, status, extra = {}) => ({ name, data: normalizeData({ kind: KIND.QUEST, status, ...extra }) });
const entry = (name, category, archived = false) => ({ name, data: normalizeData({ kind: KIND.ENTRY, category, archived }) });

test("un document sans flag du module n'est pas reconnu", () => {
  assert.equal(normalizeData(undefined), null);
  assert.equal(normalizeData({ kind: "autre" }), null);
});

test("une quête est normalisée avec des valeurs par défaut sûres", () => {
  const data = normalizeData({ kind: KIND.QUEST, status: "nimporte" });
  assert.equal(data.status, "active");
  assert.deepEqual(data.visibility, { mode: "all", users: [] });
  assert.deepEqual(data.tasks, []);
});

test("les tâches supprimées disparaissent et l'ordre suit `sort`", () => {
  const tasks = normalizeTasks({
    b: { text: "deux", sort: 20 },
    a: { text: "un", sort: 10, done: true },
    c: { text: "effacée", sort: 5, deleted: true }
  });
  assert.deepEqual(tasks.map(t => t.text), ["un", "deux"]);
  assert.deepEqual(progress(tasks), { done: 1, total: 2, complete: false });
  assert.equal(nextSort(tasks), 30);
});

test("visibilité Tous : tout le monde est propriétaire", () => {
  assert.deepEqual(visibilityToOwnership({ mode: "all" }, "u1"), { default: OWNERSHIP.OWNER, u1: OWNERSHIP.OWNER });
});

test("visibilité Privée : créateur + joueurs ajoutés seulement", () => {
  assert.deepEqual(
    visibilityToOwnership({ mode: "private", users: ["u2", "u2", "u3"] }, "u1"),
    { default: OWNERSHIP.NONE, u1: OWNERSHIP.OWNER, u2: OWNERSHIP.OWNER, u3: OWNERSHIP.OWNER }
  );
});

test("comparaison de propriété : ignore les MJ et les entrées égales au défaut", () => {
  const expected = { default: 0, u1: 3 };
  assert.ok(ownershipMatches({ default: 0, u1: 3, gm: 3 }, expected, ["gm"]));
  assert.ok(ownershipMatches({ default: 0, u1: 3, u9: 0 }, expected));
  assert.ok(!ownershipMatches({ default: 0, u1: 3, u2: 3 }, expected));
  assert.ok(!ownershipMatches({ default: 3, u1: 3 }, expected));
});

test("seuls le créateur et le MJ règlent la visibilité", () => {
  const data = normalizeData({ kind: KIND.QUEST, creator: "u1" });
  assert.ok(canManageVisibility(data, { id: "u1", isGM: false }));
  assert.ok(canManageVisibility(data, { id: "gm", isGM: true }));
  assert.ok(!canManageVisibility(data, { id: "u2", isGM: false }));
});

test("quêtes rangées par statut, terminées et échouées repliées ensemble", () => {
  const groups = groupQuests([
    quest("B", "active"), quest("A", "active"), quest("C", "pending"), quest("D", "done"), quest("E", "failed")
  ]);
  assert.deepEqual(groups.map(g => [g.key, g.collapsed, g.items.map(i => i.name)]), [
    ["active", false, ["A", "B"]],
    ["pending", false, ["C"]],
    ["closed", true, ["D", "E"]]
  ]);
});

test("entrées rangées par catégorie, sans catégorie en dernier, archives à part", () => {
  const groups = groupEntries([entry("x", "Lieux"), entry("y", ""), entry("z", "PNJ"), entry("w", "PNJ", true)]);
  assert.deepEqual(groups.map(g => [g.key, g.category ?? null, g.items.map(i => i.name)]), [
    ["category", "Lieux", ["x"]],
    ["category", "PNJ", ["z"]],
    ["category", "", ["y"]],
    ["archived", null, ["w"]]
  ]);
});

test("catégories connues sans doublon de casse", () => {
  assert.deepEqual(knownCategories([entry("a", "PNJ"), entry("b", "pnj"), entry("c", "Lieux"), entry("d", "")]), ["Lieux", "PNJ"]);
});

test("un élément flottant reste dans l'écran", () => {
  assert.deepEqual(clampPosition({ left: -50, top: 5000 }, { width: 40, height: 40 }, { width: 800, height: 600 }), { left: 4, top: 556 });
});
