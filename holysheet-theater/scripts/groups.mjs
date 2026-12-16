/**
 * HolySheet Theater — groupes de scène.
 *
 * Demande du 16 déc. : « comme pour la troupe », mais un groupe mélange des
 * acteurs ET des éléments de scène. Glisser le groupe sur la carte pose tout
 * son contenu côte à côte (pas de disposition mémorisée : choix utilisateur).
 *
 * Stockage : réglage de monde { id, name, actors: [actorId], elements: [elementId] }.
 * Un membre supprimé ou sans image est simplement ignoré.
 */

import { MODULE_ID, localize, format } from "./constants.mjs";
import { hasSet, listSetActors } from "./sets.mjs";
import { getElement, isUsable, listElements } from "./elements.mjs";

const SETTING = "groups";
const { DialogV2 } = foundry.applications.api;

export function registerGroupSetting(onChange) {
  game.settings.register(MODULE_ID, SETTING, {
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange
  });
}

export function getGroups() {
  return foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? []);
}

export function getGroup(id) {
  return getGroups().find((g) => g.id === id) ?? null;
}

/** Contenu encore valide d'un groupe : { actors: [Actor], elements: [element] }. */
export function groupMembers(group) {
  return {
    actors: (group?.actors ?? []).map((id) => game.actors.get(id)).filter((a) => hasSet(a)),
    elements: (group?.elements ?? []).map((id) => getElement(id)).filter(isUsable)
  };
}

async function saveGroups(groups) {
  await game.settings.set(MODULE_ID, SETTING, groups);
}

/** Fenêtre de création / modification : nom + deux listes à cocher. */
export async function editGroup(id = null, draft = null) {
  const actors = listSetActors();
  const elements = listElements();
  if (!actors.length && !elements.length) return ui.notifications.warn(localize("HST.Group.NothingToPick"));
  const group = id ? getGroup(id) : null;
  const source = draft ?? group;
  const pickedActors = new Set(source?.actors ?? []);
  const pickedElements = new Set(source?.elements ?? []);
  const esc = foundry.utils.escapeHTML;

  const list = (items, name, picked) => items.map((item) => `
    <label class="hst-check">
      <input type="checkbox" name="${name}" value="${item.id}" ${picked.has(item.id) ? "checked" : ""}>
      <span>${esc(item.name)}</span>
    </label>`).join("") || `<p class="hst-hint">${localize("HST.Group.NoneOfKind")}</p>`;

  const result = await DialogV2.prompt({
    window: { title: localize(group ? "HST.Group.EditTitle" : "HST.Group.AddTitle") },
    classes: ["holysheet", "hs-theme-lueur", "hst-dialog"],
    content: `
      <label class="hst-field"><span>${localize("HST.Group.Name")}</span>
        <input type="text" name="name" value="${esc(source?.name ?? "")}" placeholder="${localize("HST.Group.NamePlaceholder")}" required autofocus>
      </label>
      <p class="hst-hint">${localize("HST.Group.Pick")}</p>
      <h4 class="hst-section-title">${localize("HST.Tab.Actors")}</h4>
      <div class="hst-checklist">${list(actors, "groupActors", pickedActors)}</div>
      <h4 class="hst-section-title">${localize("HST.Tab.Elements")}</h4>
      <div class="hst-checklist">${list(elements, "groupElements", pickedElements)}</div>`,
    ok: {
      label: localize("HST.Group.Save"),
      icon: "fa-solid fa-check",
      callback: (_event, button) => {
        // Piège : des cases nommées « elements » masquaient `form.elements` (les
        // champs nommés d'un <form> écrasent ses propriétés natives), d'où
        // l'enregistrement impossible. Noms préfixés + querySelector.
        const form = button.form;
        const checked = (name) => Array.from(form.querySelectorAll(`input[name="${name}"]:checked`)).map((i) => i.value);
        return {
          name: form.querySelector('input[name="name"]').value.trim(),
          actors: checked("groupActors"),
          elements: checked("groupElements")
        };
      }
    },
    rejectClose: false
  });
  if (!result) return;
  if (!result.name) {
    ui.notifications.warn(localize("HST.Group.NameRequired"));
    return editGroup(id, result);
  }

  const groups = getGroups();
  const existing = group && groups.find((g) => g.id === group.id);
  if (existing) Object.assign(existing, result);
  else groups.push({ id: foundry.utils.randomID(), ...result });
  await saveGroups(groups);
}

export async function deleteGroup(id) {
  const group = getGroup(id);
  if (!group) return;
  const ok = await DialogV2.confirm({
    window: { title: localize("HST.Group.DeleteTitle") },
    content: `<p>${format("HST.Group.DeleteContent", { name: foundry.utils.escapeHTML(group.name) })}</p>`,
    rejectClose: false
  });
  if (ok) await saveGroups(getGroups().filter((g) => g.id !== id));
}
