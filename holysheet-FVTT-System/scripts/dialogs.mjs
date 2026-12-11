import { clampPercent, SYSTEM_ID } from "./config.mjs";
import { localize, renderTemplate } from "./utils.mjs";

/**
 * Dialogues de la fiche, en DialogV2 (l'ancien `Dialog` V1 est deprecie en v14).
 * Chaque fonction renvoie les donnees saisies, ou null si la fenetre est fermee.
 */
const { DialogV2 } = foundry.applications.api;
const DIALOG_CLASSES = ["holysheet", "hs-theme-cuir", "hs-dialog"];
const tpl = (name) => `systems/${SYSTEM_ID}/templates/dialogs/${name}.hbs`;

/** Bonus/malus permanent d'un jet. Renvoie un nombre (0 = retirer) ou null. */
export async function promptRollModifier({ label, current }) {
  const content = await renderTemplate(tpl("modifier-dialog"), { current: Number(current) || 0 });
  return DialogV2.wait({
    window: { title: localize("HOLYSHEET.Dialog.ModifierTitle", { label }), icon: "fa-solid fa-sliders" },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    buttons: [
      {
        action: "save",
        label: "HOLYSHEET.Action.Save",
        icon: "fa-solid fa-check",
        default: true,
        callback: (_event, button) => Number(button.form.elements.modifier.value) || 0
      },
      { action: "clear", label: "HOLYSHEET.Action.Clear", icon: "fa-solid fa-xmark", callback: () => 0 }
    ]
  });
}

/** Creation / edition d'une competence speciale. */
export async function promptSpecialSkill(skill = null) {
  const content = await renderTemplate(tpl("special-skill-dialog"), {
    name: skill?.name ?? localize("HOLYSHEET.Default.SpecialSkill"),
    value: clampPercent(skill?.value ?? 30),
    description: skill?.description ?? ""
  });
  const title = skill ? "HOLYSHEET.Dialog.EditSpecialSkill" : "HOLYSHEET.Dialog.NewSpecialSkill";

  return DialogV2.wait({
    window: { title: localize(title), icon: "fa-solid fa-star" },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    buttons: [{
      action: "save",
      label: "HOLYSHEET.Action.Save",
      icon: "fa-solid fa-check",
      default: true,
      callback: (_event, button) => {
        const elements = button.form.elements;
        return {
          id: skill?.id ?? foundry.utils.randomID(),
          name: String(elements.name.value || localize("HOLYSHEET.Default.SpecialSkill")).trim(),
          description: String(elements.description.value || ""),
          value: clampPercent(elements.value.value ?? 30)
        };
      }
    }]
  });
}

/** Ajout / retrait de monnaie. Renvoie { operation, amounts } ou null. */
export async function promptCurrencyAdjustment(currencies) {
  const content = await renderTemplate(tpl("currency-dialog"), { currencies });
  return DialogV2.wait({
    window: { title: localize("HOLYSHEET.Dialog.CurrencyTitle"), icon: "fa-solid fa-coins" },
    classes: DIALOG_CLASSES,
    content,
    rejectClose: false,
    buttons: [
      {
        action: "subtract",
        label: "HOLYSHEET.Dialog.Subtract",
        icon: "fa-solid fa-minus",
        callback: (_event, button) => readCurrencyForm(button.form, currencies, "subtract")
      },
      {
        action: "add",
        label: "HOLYSHEET.Dialog.Add",
        icon: "fa-solid fa-plus",
        default: true,
        callback: (_event, button) => readCurrencyForm(button.form, currencies, "add")
      }
    ]
  });
}

function readCurrencyForm(form, currencies, operation) {
  const amounts = {};
  for (const currency of currencies) {
    amounts[currency.key] = Math.max(0, Number(form.elements[currency.key]?.value) || 0);
  }
  return { operation, amounts };
}

/** Confirmation de suppression. */
export function confirmDelete(name) {
  return DialogV2.confirm({
    window: { title: localize("HOLYSHEET.Dialog.DeleteTitle"), icon: "fa-solid fa-trash" },
    classes: DIALOG_CLASSES,
    content: `<p>${localize("HOLYSHEET.Dialog.DeleteContent", { name: foundry.utils.escapeHTML(String(name ?? "")) })}</p>`,
    rejectClose: false
  });
}
