/**
 * Holysheet Player Journal (V2) : journal de groupe façon RPG.
 * Quêtes = listes de tâches à cocher, entrées libres rangées par catégorie.
 * Tout est manuel, écrit à plusieurs, stocké dans des Journaux natifs.
 */
import { KIND, MODULE_ID } from "./model.mjs";
import { localize, registerSettings } from "./settings.mjs";
import {
  createDoc, ensureFolder, findFolder, isJournalDoc, listDocs, reconcileAll, reconcileOne, registerGuards
} from "./store.mjs";
import { getJournalApp, toggleJournal } from "./journal-app.mjs";
import { mountButton, renderTracker, reposition } from "./hud.mjs";

Hooks.once("init", () => {
  registerSettings();
  registerGuards();
  foundry.applications.handlebars.loadTemplates([
    `modules/${MODULE_ID}/templates/journal.hbs`,
    `modules/${MODULE_ID}/templates/tracker.hbs`
  ]);

  game.modules.get(MODULE_ID).api = {
    open: () => getJournalApp().render({ force: true }),
    toggle: toggleJournal,
    createQuest: name => createDoc(KIND.QUEST, { name }),
    createEntry: (name, category) => createDoc(KIND.ENTRY, { name, category }),
    quests: () => listDocs(KIND.QUEST),
    entries: () => listDocs(KIND.ENTRY)
  };
});

Hooks.once("ready", async () => {
  mountButton();
  renderTracker();
  if (game.user.isGM) {
    await ensureFolder();
    await promptPlayerPermission();
    await reconcileAll();
  }
});

/* ---- Rafraîchissement en direct ------------------------------------------ */

const refreshAll = foundry.utils.debounce(() => {
  const app = getJournalApp();
  if (app.rendered) app.requestRefresh();
  renderTracker();
}, 60);

for (const hook of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"]) {
  Hooks.on(hook, doc => {
    if (!isJournalDoc(doc)) return;
    if (hook !== "deleteJournalEntry") reconcileOne(doc);
    refreshAll();
  });
}

// Quêtes suivies (flag de l'utilisateur) et changement de MJ actif.
Hooks.on("updateUser", (user, changes) => {
  if (user.isSelf && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) refreshAll();
});
// Un MJ qui se connecte applique la visibilité réglée pendant son absence.
Hooks.on("userConnected", (user, connected) => {
  if (connected && user.isGM) setTimeout(() => reconcileAll(), 1000);
});
Hooks.on(`${MODULE_ID}.refresh`, refreshAll);

// Le tracker suit les boutons natifs.
Hooks.on("renderSceneControls", () => reposition());
window.addEventListener("resize", foundry.utils.debounce(() => reposition(), 100));

/* ---- Onglet Journal natif : on y masque nos documents --------------------- */

Hooks.on("renderJournalDirectory", (_app, html) => {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;
  for (const el of root.querySelectorAll("[data-entry-id], [data-document-id]")) {
    const id = el.dataset.entryId ?? el.dataset.documentId;
    if (isJournalDoc(game.journal.get(id))) el.remove();
  }
  const folder = findFolder();
  if (folder) root.querySelectorAll(`[data-folder-id="${folder.id}"]`).forEach(el => el.remove());
});

/* ---- Droit « Créer des journaux » pour les joueurs ------------------------ */

/**
 * Les joueurs créent des quêtes eux-mêmes : il leur faut le droit natif
 * JOURNAL_CREATE (réservé par défaut aux joueurs de confiance). On le propose
 * une fois au MJ, puis on se contente d'un avertissement s'il a refusé.
 */
async function promptPlayerPermission() {
  const PLAYER = CONST.USER_ROLES.PLAYER;
  const allowed = game.permissions?.JOURNAL_CREATE ?? [];
  if (allowed.includes(PLAYER)) return;
  if (game.settings.get(MODULE_ID, "permissionPromptDone")) {
    ui.notifications.warn(localize("Notify.PlayersCannotCreate"));
    return;
  }
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: localize("Title") },
    content: `<p>${localize("Confirm.GrantPermission")}</p>`
  });
  await game.settings.set(MODULE_ID, "permissionPromptDone", true);
  if (!ok) return;
  const permissions = foundry.utils.deepClone(game.permissions);
  const roles = new Set([...(permissions.JOURNAL_CREATE ?? []), PLAYER, CONST.USER_ROLES.TRUSTED,
    CONST.USER_ROLES.ASSISTANT, CONST.USER_ROLES.GAMEMASTER]);
  permissions.JOURNAL_CREATE = [...roles].sort();
  await game.settings.set("core", "permissions", permissions);
  ui.notifications.info(localize("Notify.PermissionGranted"));
}
