/**
 * HolySheet Theater — onglet natif « Théâtre » de la sidebar droite (MJ).
 *
 * Retour utilisateur du 15 déc. : pas de fenêtre, un panneau qui se déploie
 * comme les onglets natifs, et l'icône placée comme les autres, sous Acteurs.
 * On déclare donc un VRAI onglet (lu dans le code de Foundry v14.371,
 * client/applications/sidebar/sidebar.mjs) :
 * - une entrée dans `Sidebar.TABS` (l'ordre d'insertion = l'ordre d'affichage) ;
 * - une application `AbstractSidebarTab` dans `CONFIG.ui` ;
 * - la clé de TABS, la clé de CONFIG.ui et `tabName` doivent être identiques,
 *   et SANS tiret (Foundry retire l'ancienne classe avec /active-\w+/).
 * Le tout au hook « setup » : `ui.*` est instancié juste après, « ready » est trop tard.
 *
 * Chaque ligne se glisse sur le plateau pour y poser le personnage
 * (hook `dropCanvasData` dans main.mjs).
 *
 * 0.3.0 (demande du 16 déc.) : le panneau sépare les ACTEURS (personnages et
 * troupes), les ÉLÉMENTS de scène et les GROUPES de scène, par trois
 * sous-onglets. « + Ajouter » propose Acteur ou Élément.
 */

import { MODULE_ID, DRAG_TYPE, EXPRESSIONS, localize, format } from "./constants.mjs";
import { listSetActors, getImages, hasSet, deleteSet } from "./sets.mjs";
import { openSetEditor } from "./set-editor.mjs";
import { getTroupes, troupeMembers, editTroupe, deleteTroupe } from "./troupes.mjs";
import { listElements, deleteElement } from "./elements.mjs";
import { openElementEditor } from "./element-editor.mjs";
import { getGroups, groupMembers, editGroup, deleteGroup } from "./groups.mjs";

const VIEWS = ["actors", "elements", "groups"];

export const TAB_NAME = "hstTheater";

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const { AbstractSidebarTab, Sidebar } = foundry.applications.sidebar;

export class TheaterTab extends HandlebarsApplicationMixin(AbstractSidebarTab) {
  static tabName = TAB_NAME;

  static DEFAULT_OPTIONS = {
    classes: ["holysheet", "hs-theme-lueur", "hst-tab"],
    actions: {
      add: TheaterTab.#onAdd,
      view: TheaterTab.#onView,
      addSet: TheaterTab.#onAddSet,
      addElement: () => openElementEditor(),
      editElement: (_event, target) => openElementEditor(target.closest("[data-element-id]")?.dataset.elementId),
      deleteElement: (_event, target) => deleteElement(target.closest("[data-element-id]")?.dataset.elementId),
      addGroup: () => editGroup(),
      editGroup: (_event, target) => editGroup(target.closest("[data-group-id]")?.dataset.groupId),
      deleteGroup: (_event, target) => deleteGroup(target.closest("[data-group-id]")?.dataset.groupId),
      addTroupe: () => editTroupe(),
      editTroupe: (_event, target) => editTroupe(target.closest("[data-troupe-id]")?.dataset.troupeId),
      deleteTroupe: (_event, target) => deleteTroupe(target.closest("[data-troupe-id]")?.dataset.troupeId),
      toggleTroupe: TheaterTab.#onToggleTroupe,
      editSet: TheaterTab.#onEditSet,
      deleteSet: TheaterTab.#onDeleteSet
    }
  };

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/theater-tab.hbs` } };

  /** Troupes et groupes dépliés (état d'affichage local, non sauvegardé). */
  #expanded = new Set();

  /** Sous-onglet affiché : actors | elements | groups. */
  #view = "actors";

  /** Sécurité : jamais de panneau pour un joueur, même si l'onglet était déclaré. */
  _canRender(options) {
    if (!game.user?.isGM) return false;
    return super._canRender(options);
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.view = this.#view;
    context.views = VIEWS.map((id) => ({ id, label: localize(`HST.Tab.${id[0].toUpperCase()}${id.slice(1)}`), active: id === this.#view }));
    context.isActors = this.#view === "actors";
    context.isElements = this.#view === "elements";
    context.isGroups = this.#view === "groups";
    context.elements = listElements().map((e) => ({
      id: e.id,
      name: e.name,
      img: e.variants[0].src,
      count: e.variants.filter((v) => v.src).length,
      shared: Boolean(e.players?.length)
    }));
    context.groups = getGroups().map((g) => {
      const { actors, elements } = groupMembers(g);
      return {
        id: g.id,
        name: g.name,
        count: actors.length + elements.length,
        expanded: this.#expanded.has(g.id),
        actors: actors.map((a) => ({ id: a.id, name: a.name, img: getImages(a).neutral })),
        elements: elements.map((e) => ({ id: e.id, name: e.name, img: e.variants[0].src }))
      };
    });
    context.sets = listSetActors().map((actor) => {
      const images = getImages(actor);
      return {
        id: actor.id,
        name: actor.name,
        img: images.neutral,
        count: EXPRESSIONS.filter((e) => images[e.id]).length,
        total: EXPRESSIONS.length
      };
    });
    context.troupes = getTroupes().map((t) => {
      const members = troupeMembers(t);
      return {
        id: t.id,
        name: t.name,
        count: members.length,
        expanded: this.#expanded.has(t.id),
        members: members.map((a) => ({ id: a.id, name: a.name, img: getImages(a).neutral }))
      };
    });
    return context;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    // Glisser une ligne = transporter son id jusqu'au plateau (hook dropCanvasData).
    // Un membre glissé dans une troupe / un groupe ne doit pas emporter tout le groupe.
    const bind = (selector, key, data) => {
      for (const el of this.element.querySelectorAll(selector)) {
        el.addEventListener("dragstart", (event) => {
          event.stopPropagation();
          event.dataTransfer.setData("text/plain", JSON.stringify({ type: DRAG_TYPE, [key]: el.dataset[data] }));
        });
      }
    };
    bind(".hst-set[data-actor-id]", "actorId", "actorId");
    bind(".hst-set[data-element-id]", "elementId", "elementId");
    bind(".hst-troupe__head[data-troupe-id]", "troupeId", "troupeId");
    bind(".hst-troupe__head[data-group-id]", "groupId", "groupId");
  }

  static #onView(_event, target) {
    const view = target.dataset.view;
    if (!VIEWS.includes(view) || view === this.#view) return;
    this.#view = view;
    this.render();
  }

  /** « + Ajouter » : Acteur ou Élément (demande du 16 déc.). */
  static async #onAdd() {
    const choice = await DialogV2.wait({
      window: { title: localize("HST.AddChoice.Title") },
      classes: ["holysheet", "hs-theme-lueur", "hst-dialog"],
      content: `<p class="hst-hint">${localize("HST.AddChoice.Hint")}</p>`,
      buttons: [
        { action: "actor", label: localize("HST.AddChoice.Actor"), icon: "fa-solid fa-user", default: this.#view !== "elements" },
        { action: "element", label: localize("HST.AddChoice.Element"), icon: "fa-solid fa-chess-rook", default: this.#view === "elements" }
      ],
      rejectClose: false
    });
    if (choice === "actor") {
      if (this.#view !== "actors") { this.#view = "actors"; this.render(); }
      return TheaterTab.#onAddSet.call(this);
    }
    if (choice === "element") {
      if (this.#view !== "elements") { this.#view = "elements"; this.render(); }
      return openElementEditor();
    }
  }

  static #onToggleTroupe(_event, target) {
    const id = target.closest("[data-troupe-id], [data-group-id]")?.dataset;
    if (!id) return;
    return this.#toggle(id.troupeId ?? id.groupId);
  }

  #toggle(id) {
    if (!id) return;
    if (this.#expanded.has(id)) this.#expanded.delete(id);
    else this.#expanded.add(id);
    this.render();
  }

  static async #onAddSet() {
    const candidates = game.actors.filter((a) => !hasSet(a)).sort((a, b) => a.name.localeCompare(b.name));
    if (!candidates.length) return ui.notifications.warn(localize("HST.Notify.NoActor"));

    const options = candidates
      .map((a) => `<option value="${a.id}">${foundry.utils.escapeHTML(a.name)}</option>`)
      .join("");
    const actorId = await DialogV2.prompt({
      window: { title: localize("HST.Add.Title") },
      classes: ["holysheet", "hs-theme-lueur", "hst-dialog"],
      content: `<label class="hst-field"><span>${localize("HST.Add.Actor")}</span><select name="actorId">${options}</select></label>`,
      ok: {
        label: localize("HST.Add.Next"),
        icon: "fa-solid fa-arrow-right",
        callback: (_event, button) => button.form.elements.actorId.value
      },
      rejectClose: false
    });
    const actor = game.actors.get(actorId);
    if (actor) openSetEditor(actor);
  }

  static #onEditSet(_event, target) {
    const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
    if (actor) openSetEditor(actor);
  }

  static async #onDeleteSet(_event, target) {
    const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
    if (!actor) return;
    const ok = await DialogV2.confirm({
      window: { title: localize("HST.Delete.Title") },
      content: `<p>${format("HST.Delete.Content", { name: foundry.utils.escapeHTML(actor.name) })}</p>`,
      rejectClose: false
    });
    if (ok) await deleteSet(actor);
  }
}

/** À appeler au hook « setup ». Place l'onglet juste sous Acteurs (demande utilisateur). */
export function registerTheaterTab() {
  if (!game.user?.isGM) return;
  CONFIG.ui[TAB_NAME] = TheaterTab;
  const entry = { tooltip: "HST.Window.Title", icon: "fa-solid fa-masks-theater", gmOnly: true };
  const tabs = {};
  for (const [key, value] of Object.entries(Sidebar.TABS)) {
    tabs[key] = value;
    if (key === "actors") tabs[TAB_NAME] = entry;
  }
  tabs[TAB_NAME] ??= entry;                     // pas d'onglet Acteurs ? on l'ajoute à la fin
  Sidebar.TABS = tabs;
}

/** Rafraîchit le panneau (et sa version détachée) quand un jeu change. */
export function refreshTheaterTab() {
  if (ui[TAB_NAME]?.rendered) ui[TAB_NAME].render();
}
