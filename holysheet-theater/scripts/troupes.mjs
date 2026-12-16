/**
 * HolySheet Theater — troupes (groupes de personnages).
 *
 * Demande du 16 déc. : « Ajouter une troupe », un nom, puis on coche les
 * personnages qui ont des illustrations. Glisser la troupe sur la carte pose
 * tous ses membres d'un coup.
 *
 * Stockage : réglage de monde (une troupe n'appartient à aucun acteur). Un
 * membre est un id d'acteur ; un acteur supprimé ou sans illustrations est
 * simplement ignoré à l'affichage et à la pose.
 */

import { MODULE_ID, localize, format } from "./constants.mjs";
import { hasSet, listSetActors } from "./sets.mjs";

const SETTING = "troupes";
const { DialogV2 } = foundry.applications.api;

export function registerTroupeSetting(onChange) {
  game.settings.register(MODULE_ID, SETTING, {
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange
  });
}

export function getTroupes() {
  return foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? []);
}

export function getTroupe(id) {
  return getTroupes().find((t) => t.id === id) ?? null;
}

/** Membres encore valides (acteur existant avec un jeu d'illustrations). */
export function troupeMembers(troupe) {
  return (troupe?.members ?? []).map((id) => game.actors.get(id)).filter((a) => hasSet(a));
}

async function saveTroupes(troupes) {
  await game.settings.set(MODULE_ID, SETTING, troupes);
}

/**
 * Fenêtre de création / modification : nom + cases à cocher.
 * `draft` = saisie précédente, pour rouvrir la fenêtre sans perdre les cases
 * cochées si le nom manquait (un clic sur le bouton ne passe pas par la
 * validation du formulaire, `required` ne suffit donc pas).
 */
export async function editTroupe(id = null, draft = null) {
  const actors = listSetActors();
  if (!actors.length) return ui.notifications.warn(localize("HST.Troupe.NoCharacters"));
  const troupe = id ? getTroupe(id) : null;
  const members = new Set((draft ?? troupe)?.members ?? []);
  const esc = foundry.utils.escapeHTML;

  const rows = actors.map((a) => `
    <label class="hst-check">
      <input type="checkbox" name="members" value="${a.id}" ${members.has(a.id) ? "checked" : ""}>
      <span>${esc(a.name)}</span>
    </label>`).join("");

  const result = await DialogV2.prompt({
    window: { title: localize(troupe ? "HST.Troupe.EditTitle" : "HST.Troupe.AddTitle") },
    classes: ["holysheet", "hs-theme-lueur", "hst-dialog"],
    content: `
      <label class="hst-field"><span>${localize("HST.Troupe.Name")}</span>
        <input type="text" name="name" value="${esc((draft ?? troupe)?.name ?? "")}" placeholder="${localize("HST.Troupe.NamePlaceholder")}" required autofocus>
      </label>
      <p class="hst-hint">${localize("HST.Troupe.Pick")}</p>
      <div class="hst-checklist">${rows}</div>`,
    ok: {
      label: localize("HST.Troupe.Save"),
      icon: "fa-solid fa-check",
      callback: (_event, button) => {
        const form = button.form;
        return {
          name: form.elements.name.value.trim(),
          members: Array.from(form.querySelectorAll('input[name="members"]:checked')).map((i) => i.value)
        };
      }
    },
    rejectClose: false
  });
  if (!result) return;
  if (!result.name) {
    ui.notifications.warn(localize("HST.Troupe.NameRequired"));
    return editTroupe(id, result);
  }

  const troupes = getTroupes();
  if (troupe) {
    const t = troupes.find((x) => x.id === troupe.id);
    if (t) Object.assign(t, result);
  } else {
    troupes.push({ id: foundry.utils.randomID(), ...result });
  }
  await saveTroupes(troupes);
}

export async function deleteTroupe(id) {
  const troupe = getTroupe(id);
  if (!troupe) return;
  const ok = await DialogV2.confirm({
    window: { title: localize("HST.Troupe.DeleteTitle") },
    content: `<p>${format("HST.Troupe.DeleteContent", { name: foundry.utils.escapeHTML(troupe.name) })}</p>`,
    rejectClose: false
  });
  if (ok) await saveTroupes(getTroupes().filter((t) => t.id !== id));
}
