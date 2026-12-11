/**
 * Fenêtre Journal : la même pour les joueurs et le MJ (pas d'interface MJ
 * séparée, décision de cadrage). Liste à gauche, détail à droite, deux onglets.
 */
import {
  KIND, MODULE_ID, STATUSES, VISIBILITY, canManageVisibility, groupEntries, groupQuests,
  knownCategories, progress
} from "./model.mjs";
import {
  addTask, canCreate, createDoc, deleteTask, destroy, getData, getFollowed, listDocs,
  rename, retire, setTask, setVisibility, toggleFollow, updateFlags
} from "./store.mjs";
import { localize } from "./settings.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class PlayerJournalApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "holysheet-player-journal",
    classes: ["holysheet", "hs-theme-lueur", "pj-app"],
    tag: "div",
    window: { title: "PLAYER_JOURNAL.Title", icon: "fa-solid fa-book-journal-whills", resizable: true },
    position: { width: 860, height: 640 },
    actions: {
      pjTab: PlayerJournalApp.#onTab,
      pjSelect: PlayerJournalApp.#onSelect,
      pjCreate: PlayerJournalApp.#onCreate,
      pjFollow: PlayerJournalApp.#onFollow,
      pjAddTask: PlayerJournalApp.#onAddTask,
      pjDeleteTask: PlayerJournalApp.#onDeleteTask,
      pjRetire: PlayerJournalApp.#onRetire,
      pjRestore: PlayerJournalApp.#onRestore,
      pjDestroy: PlayerJournalApp.#onDestroy,
      pjEdit: PlayerJournalApp.#onEdit,
      pjEditSave: PlayerJournalApp.#onEditSave,
      pjEditCancel: PlayerJournalApp.#onEditCancel
    }
  };

  static PARTS = {
    body: { template: `modules/${MODULE_ID}/templates/journal.hbs`, scrollable: [".pj-list", ".pj-detail"] }
  };

  /** Onglet courant : `quest` ou `entry`. */
  tab = KIND.QUEST;
  /** Document sélectionné par onglet. */
  selection = { [KIND.QUEST]: null, [KIND.ENTRY]: null };
  /** MJ : ne montrer que ce que voit ce joueur (id) ou tout (""). */
  gmFilter = "";
  /** Sections dont l'état ouvert/fermé a été changé à la main. */
  #openState = new Map();
  /**
   * Textes libres (description, détails de tâche, contenu d'entrée) en cours
   * d'édition : clé -> brouillon. Le brouillon survit à un rafraîchissement
   * venu d'un autre joueur.
   */
  #drafts = new Map();
  /** Texte à placer sous le curseur au prochain rendu. */
  #focusText = null;
  /** Remettre le curseur dans « Nouvelle tâche » au prochain rendu. */
  #focusNewTask = false;
  #pendingRefresh = false;

  /* ---- Rafraîchissement ---------------------------------------------------- */

  /**
   * Rafraîchit sans faire perdre la saisie en cours : si le joueur tape dans
   * un champ de la fenêtre, on attend qu'il en sorte.
   */
  requestRefresh() {
    if (!this.rendered) return;
    // Un texte libre est en cours d'édition : on ne redessine pas sous les
    // doigts du joueur, la validation ou l'annulation redessinera tout.
    if (this.#drafts.size) return;
    const active = document.activeElement;
    const typing = active && this.element.contains(active)
      && (active.matches("input[type=text], input:not([type]), textarea, [contenteditable=true]") || active.closest("prose-mirror"));
    const idleNewTask = active?.matches?.("[data-pj-new-task]") && !active.value;
    if (!typing || idleNewTask) return this.render();
    if (this.#pendingRefresh) return;
    this.#pendingRefresh = true;
    active.addEventListener("focusout", () => {
      this.#pendingRefresh = false;
      setTimeout(() => this.render(), 50);
    }, { once: true });
  }

  /* ---- Contexte ------------------------------------------------------------ */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const isGM = game.user.isGM;
    const viewer = isGM && this.gmFilter ? game.users.get(this.gmFilter) ?? game.user : game.user;
    const followed = getFollowed();
    const players = game.users.filter(u => !u.isGM).map(u => ({ id: u.id, name: u.name }));

    const quests = listDocs(KIND.QUEST, viewer);
    const entries = listDocs(KIND.ENTRY, viewer);
    const items = this.tab === KIND.QUEST ? quests : entries;

    // Sélection : on garde la précédente si elle est toujours visible.
    let selectedId = this.selection[this.tab];
    if (!items.some(i => i.id === selectedId)) selectedId = this.selection[this.tab] = null;

    const decorate = item => {
      const p = item.data.kind === KIND.QUEST ? progress(item.data.tasks) : null;
      return {
        id: item.id,
        name: item.name,
        selected: item.id === selectedId,
        followed: followed.includes(item.id),
        private: item.data.visibility.mode === VISIBILITY.PRIVATE,
        progress: p && p.total ? `${p.done}/${p.total}` : "",
        status: item.data.status,
        statusLabel: item.data.status ? localize(`Status.${item.data.status}`) : ""
      };
    };
    const rawGroups = this.tab === KIND.QUEST ? groupQuests(items) : groupEntries(items);
    const groups = rawGroups
      .filter(g => g.items.length || g.key === "active")
      .map(g => {
        const stateKey = `${this.tab}:${g.key}:${g.category ?? ""}`;
        const label = g.key === "category"
          ? (g.category || localize("NoCategory"))
          : localize(`Groups.${g.key}`);
        return {
          stateKey,
          label,
          count: g.items.length,
          open: this.#openState.has(stateKey) ? this.#openState.get(stateKey) : !g.collapsed,
          items: g.items.map(decorate)
        };
      });

    const selected = selectedId ? await this.#prepareDetail(game.journal.get(selectedId), { followed, players, entries }) : null;

    return Object.assign(context, {
      isGM,
      tab: this.tab,
      isQuestTab: this.tab === KIND.QUEST,
      canCreate: canCreate(),
      createLabel: localize(this.tab === KIND.QUEST ? "Actions.NewQuest" : "Actions.NewEntry"),
      emptyLabel: localize(this.tab === KIND.QUEST ? "Empty.Quests" : "Empty.Entries"),
      players: players.map(p => ({ ...p, selected: p.id === this.gmFilter })),
      gmFilter: this.gmFilter,
      groups,
      hasItems: items.length > 0,
      selected
    });
  }

  async #prepareDetail(doc, { followed, players, entries }) {
    const data = getData(doc);
    if (!data) return null;
    const canManage = canManageVisibility(data, game.user);
    const creator = game.users.get(data.creator);
    const base = {
      id: doc.id,
      name: doc.name,
      isQuest: data.kind === KIND.QUEST,
      canEdit: doc.isOwner,
      canManage,
      isGM: game.user.isGM,
      creatorName: creator?.name ?? localize("UnknownUser"),
      isPrivate: data.visibility.mode === VISIBILITY.PRIVATE,
      visibilityLabel: localize(data.visibility.mode === VISIBILITY.PRIVATE ? "Visibility.private" : "Visibility.all"),
      visibilityUsers: players
        .filter(p => p.id !== data.creator)
        .map(p => ({ ...p, checked: data.visibility.users.includes(p.id) })),
      sharedWith: data.visibility.users.map(id => game.users.get(id)?.name).filter(Boolean).join(", ")
    };

    if (data.kind === KIND.QUEST) {
      const p = progress(data.tasks);
      return Object.assign(base, {
        status: data.status,
        statusOptions: STATUSES.map(s => ({ value: s, label: localize(`Status.${s}`), selected: s === data.status })),
        isClosed: data.status === "done" || data.status === "failed",
        followed: followed.includes(doc.id),
        tasks: data.tasks.map(t => ({
          ...t,
          details: this.#textField(`task:${doc.id}:${t.id}`, t.description, base.canEdit)
        })),
        progress: p,
        progressPct: p.total ? Math.round((p.done / p.total) * 100) : 0,
        description: this.#textField(`description:${doc.id}`, data.description, base.canEdit)
      });
    }

    return Object.assign(base, {
      category: data.category,
      categories: knownCategories(entries),
      archived: data.archived,
      content: this.#textField(`content:${doc.id}`, data.content, base.canEdit, true)
    });
  }

  /** Contexte d'un texte libre : lecture, ou édition avec son brouillon. */
  #textField(key, value, canEdit, tall = false) {
    const editing = canEdit && this.#drafts.has(key);
    return {
      key,
      value: toPlainText(value),
      draft: editing ? this.#drafts.get(key) : "",
      editing,
      canEdit,
      tall
    };
  }

  /* ---- Rendu --------------------------------------------------------------- */

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element;

    // Champs simples : enregistrés à la sortie du champ (évènement `change`).
    root.querySelectorAll("[data-pj-field]").forEach(el => el.addEventListener("change", ev => this.#onFieldChange(ev)));

    // Ajout d'une tâche avec Entrée.
    root.querySelector("[data-pj-new-task]")?.addEventListener("keydown", ev => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      PlayerJournalApp.#onAddTask.call(this, ev, ev.currentTarget);
    });

    // Mémorise l'état des sections repliables.
    root.querySelectorAll("details[data-state-key]").forEach(el => el.addEventListener("toggle", () => {
      this.#openState.set(el.dataset.stateKey, el.open);
    }));

    // Textes libres : on garde le brouillon à chaque frappe ; Ctrl+Entrée
    // valide, Échap annule.
    root.querySelectorAll("textarea[data-pj-text]").forEach(area => {
      area.addEventListener("input", () => this.#drafts.set(area.dataset.pjText, area.value));
      area.addEventListener("keydown", ev => {
        if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
          ev.preventDefault();
          this.#saveText(area.dataset.pjText);
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          this.#drafts.delete(area.dataset.pjText);
          this.render();
        }
      });
    });
    if (this.#focusNewTask) {
      this.#focusNewTask = false;
      root.querySelector("[data-pj-new-task]")?.focus();
    }
    const focusKey = this.#focusText;
    this.#focusText = null;
    if (focusKey) {
      const area = root.querySelector(`textarea[data-pj-text="${CSS.escape(focusKey)}"]`);
      area?.focus();
      area?.setSelectionRange(area.value.length, area.value.length);
    }
  }

  async #saveText(key) {
    if (!this.#drafts.has(key)) return;
    const text = this.#drafts.get(key).replace(/\s+$/, "");
    this.#drafts.delete(key);
    const [field, docId, taskId] = key.split(":");
    const doc = game.journal.get(docId);
    if (!doc) return this.render();
    const data = getData(doc);
    const current = field === "task" ? data.tasks.find(t => t.id === taskId)?.description : data[field];
    if (toPlainText(current) !== text) {
      if (field === "task") await setTask(doc, taskId, { description: text });
      else await updateFlags(doc, { [field]: text });
    }
    this.render();
  }

  async #onFieldChange(event) {
    const el = event.currentTarget;
    const field = el.dataset.pjField;
    if (field === "gmFilter") {
      this.gmFilter = el.value;
      return this.render();
    }
    const doc = game.journal.get(el.closest("[data-doc-id]")?.dataset.docId);
    if (!doc) return;
    const data = getData(doc);
    switch (field) {
      case "name": return rename(doc, el.value);
      case "status": return updateFlags(doc, { status: el.value });
      case "category": return updateFlags(doc, { category: el.value.trim() });
      case "taskDone": return setTask(doc, el.dataset.taskId, { done: el.checked });
      case "taskText": {
        const text = el.value.trim();
        if (!text) return this.render();
        return setTask(doc, el.dataset.taskId, { text });
      }
      case "visibilityMode":
        return setVisibility(doc, { mode: el.value, users: data.visibility.users });
      case "visibilityUser": {
        const users = new Set(data.visibility.users);
        if (el.checked) users.add(el.value);
        else users.delete(el.value);
        return setVisibility(doc, { mode: VISIBILITY.PRIVATE, users: [...users] });
      }
    }
    return null;
  }

  /* ---- Actions ------------------------------------------------------------- */

  static #onTab(_event, target) {
    this.tab = target.dataset.tab === KIND.ENTRY ? KIND.ENTRY : KIND.QUEST;
    this.render();
  }

  static #onSelect(_event, target) {
    this.selection[this.tab] = target.closest("[data-doc-id]")?.dataset.docId ?? null;
    this.render();
  }

  static async #onCreate() {
    const doc = await createDoc(this.tab);
    if (!doc) return;
    this.selection[this.tab] = doc.id;
    if (this.tab === KIND.QUEST) await toggleFollow(doc.id);
    this.render();
  }

  static async #onFollow(event, target) {
    event.stopPropagation();
    const id = target.closest("[data-doc-id]")?.dataset.docId;
    if (id) await toggleFollow(id);
  }

  static async #onAddTask(_event, target) {
    const input = this.element.querySelector("[data-pj-new-task]");
    const doc = game.journal.get(target.closest("[data-doc-id]")?.dataset.docId);
    if (!doc || !input?.value.trim()) return;
    const text = input.value;
    input.value = "";
    await addTask(doc, text);
    // Le champ garde le focus, ce qui retarderait le rafraîchissement
    // automatique : on redessine tout de suite et on y remet le curseur pour
    // enchaîner les tâches.
    this.#focusNewTask = true;
    await this.render();
  }

  static async #onDeleteTask(_event, target) {
    const doc = game.journal.get(target.closest("[data-doc-id]")?.dataset.docId);
    if (doc) await deleteTask(doc, target.dataset.taskId);
  }

  static async #onRetire(_event, target) {
    const doc = game.journal.get(target.closest("[data-doc-id]")?.dataset.docId);
    if (doc) await retire(doc);
  }

  static async #onRestore(_event, target) {
    const doc = game.journal.get(target.closest("[data-doc-id]")?.dataset.docId);
    if (!doc) return;
    const data = getData(doc);
    if (data.kind === KIND.QUEST) await updateFlags(doc, { status: "active" });
    else await updateFlags(doc, { archived: false });
  }

  static #onEdit(_event, target) {
    const key = target.closest("[data-pj-text-key]")?.dataset.pjTextKey;
    if (!key || this.#drafts.has(key)) return;
    const [field, docId, taskId] = key.split(":");
    const data = getData(game.journal.get(docId));
    if (!data) return;
    const value = field === "task" ? data.tasks.find(t => t.id === taskId)?.description : data[field];
    this.#drafts.set(key, toPlainText(value));
    this.#focusText = key;
    this.render();
  }

  static #onEditSave(_event, target) {
    const key = target.closest("[data-pj-text-key]")?.dataset.pjTextKey;
    if (key) this.#saveText(key);
  }

  static #onEditCancel(_event, target) {
    const key = target.closest("[data-pj-text-key]")?.dataset.pjTextKey;
    if (!key) return;
    this.#drafts.delete(key);
    this.render();
  }

  static async #onDestroy(_event, target) {
    const doc = game.journal.get(target.closest("[data-doc-id]")?.dataset.docId);
    if (doc) await destroy(doc);
  }
}

/**
 * Les textes sont du texte brut (choix de l'utilisateur : un champ libre,
 * sans barre de mise en forme). Un ancien contenu HTML est ramené en texte.
 */
function toPlainText(value) {
  const text = String(value ?? "");
  if (!/<[a-z][\s\S]*>/i.test(text)) return text;
  const doc = new DOMParser().parseFromString(text.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n"), "text/html");
  return (doc.body.textContent ?? "").trim();
}

/** Instance unique : le bouton flottant ouvre et ferme toujours la même fenêtre. */
let instance = null;

export function getJournalApp() {
  instance ??= new PlayerJournalApp();
  return instance;
}

export function toggleJournal() {
  const app = getJournalApp();
  if (app.rendered) return app.close();
  return app.render({ force: true });
}
