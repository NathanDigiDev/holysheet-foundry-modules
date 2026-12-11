/**
 * Points d'entrée côté MJ : bouton « Rendre lisible » sur n'importe quelle
 * fiche d'objet, bouton « Créer un écrit » dans l'onglet Objets, et accès à la
 * fiche classique d'un objet devenu lisible.
 */
import { SHEET_ID } from "./model.mjs";
import { getReadable, localize } from "./settings.mjs";
import { openWizard } from "./wizard-app.mjs";

export { openWizard };

const { ApplicationV2 } = foundry.applications.api;

export function isReadable(item) {
  return Boolean(getReadable(item)) && item.getFlag("core", "sheetClass") === SHEET_ID;
}

/**
 * Ouvre la feuille que l'objet aurait sans le module : la feuille par défaut
 * de son type (réglage du monde), sinon la première disponible.
 */
export function openClassicSheet(item) {
  const entries = Object.values(CONFIG.Item.sheetClasses?.[item.type] ?? {}).filter(entry => entry.id !== SHEET_ID);
  const entry = entries.find(candidate => candidate.default) ?? entries[0];
  if (!entry) return;
  const Sheet = entry.cls;
  if (Sheet.prototype instanceof ApplicationV2) {
    const id = `ib-classic-${item.uuid.replaceAll(".", "-")}`;
    const sheet = foundry.applications.instances.get(id) ?? new Sheet({ document: item, id });
    return sheet.render({ force: true });
  }
  return new Sheet(item).render(true); // Fiche ApplicationV1 d'un ancien système.
}

/** Crée un objet du type le plus « objet » du système, puis ouvre l'assistant. */
export async function createWritten() {
  const types = (game.documentTypes?.Item ?? Item.TYPES ?? []).filter(type => type !== CONST.BASE_DOCUMENT_TYPE);
  const type = ["equipment", "loot", "item", "gear", "object", "treasure"].find(candidate => types.includes(candidate))
    ?? types[0];
  const item = await Item.implementation.create({ name: localize("NewItemName"), type });
  if (item) openWizard(item, { deleteOnCancel: true });
  return item;
}

function headerLabel(item) {
  return localize(isReadable(item) ? "Actions.ConfigureReading" : "Actions.MakeReadable");
}

export function registerIntegrationHooks() {
  /*
   * Fiches ApplicationV2 : les contrôles d'en-tête v2 exigent une action
   * déclarée par la fiche elle-même. On injecte donc un bouton dans
   * `.window-header` au rendu. `renderDocumentSheetV2` est émis pour toutes
   * les fiches de document, quel que soit le système.
   */
  Hooks.on("renderDocumentSheetV2", (sheet, element) => {
    const item = sheet.document;
    if (!game.user.isGM || item?.documentName !== "Item") return;
    if (sheet.options.classes?.includes("ib-reader")) return;
    const header = element.querySelector(".window-header");
    if (!header || header.querySelector("[data-ib-header]")) return;
    const label = headerLabel(item);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "header-control icon fa-solid fa-book-open";
    button.dataset.ibHeader = "";
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      openWizard(item);
    });
    const close = header.querySelector("[data-action='close']");
    if (close) header.insertBefore(button, close);
    else header.append(button);
  });

  // Fiches ApplicationV1 (systèmes plus anciens).
  Hooks.on("getItemSheetHeaderButtons", (sheet, buttons) => {
    const item = sheet.item ?? sheet.document;
    if (!game.user.isGM || !item) return;
    buttons.unshift({
      label: headerLabel(item),
      class: "ib-make-readable",
      icon: "fa-solid fa-book-open",
      onclick: () => openWizard(item)
    });
  });

  Hooks.on("renderItemDirectory", (_app, html) => {
    if (!game.user.isGM) return;
    const element = html instanceof HTMLElement ? html : html?.[0];
    const actions = element?.querySelector(".header-actions, .action-buttons");
    if (!actions || actions.querySelector("[data-ib-create]")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.ibCreate = "";
    button.innerHTML = `<i class="fa-solid fa-book-open"></i> ${localize("Actions.CreateWritten")}`;
    button.addEventListener("click", event => {
      event.preventDefault();
      createWritten();
    });
    actions.append(button);
  });
}
