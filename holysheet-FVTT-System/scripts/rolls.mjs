import { clampPercent, SYSTEM_ID } from "./config.mjs";
import { localize, renderTemplate } from "./utils.mjs";

const ROLL_CARD = `systems/${SYSTEM_ID}/templates/chat/roll-card.hbs`;
const ROLL_DIALOG = `systems/${SYSTEM_ID}/templates/dialogs/roll-dialog.hbs`;

/**
 * Ouvre la fenetre de jet (modificateur ponctuel) puis lance le D100.
 * Maj+clic saute la fenetre et lance directement avec le bonus permanent.
 */
export async function promptRollD100({ actor, label, target, modifier = 0, skipDialog = false }) {
  const permanent = Number(modifier) || 0;
  if (skipDialog) return rollD100({ actor, label, target, modifier: permanent });

  const content = await renderTemplate(ROLL_DIALOG, {
    label,
    target: clampPercent(target),
    permanentLabel: permanent > 0 ? `+${permanent}` : String(permanent),
    hasPermanent: permanent !== 0
  });

  const situational = await foundry.applications.api.DialogV2.wait({
    window: { title: localize("HOLYSHEET.Roll.DialogTitle", { label }), icon: "fa-solid fa-dice-d20" },
    classes: ["holysheet", "hs-theme-cuir", "hs-dialog"],
    content,
    rejectClose: false,
    buttons: [{
      action: "roll",
      label: "HOLYSHEET.Roll.RollAction",
      icon: "fa-solid fa-dice",
      default: true,
      callback: (_event, button) => Number(button.form.elements.situational.value) || 0
    }]
  });

  if (situational === null || situational === undefined) return null;
  return rollD100({ actor, label, target, modifier: permanent + situational });
}

/** Jet 1d100 sous la cible : critique 1-10, echec critique 91-100. */
export async function rollD100({ actor, label, target, modifier = 0 }) {
  const rawTarget = clampPercent(target);
  const numericModifier = Number(modifier) || 0;
  const finalTarget = clampPercent(rawTarget + numericModifier, rawTarget);
  const roll = new Roll("1d100", actor.getRollData());
  await roll.evaluate();

  const natural = roll.total;
  const success = natural <= finalTarget;
  const critical = success && natural >= 1 && natural <= 10;
  const fumble = !success && natural >= 91 && natural <= 100;
  const outcome = critical ? "critical" : fumble ? "fumble" : success ? "success" : "failure";
  const statusKey = { critical: "Critical", fumble: "Fumble", success: "Success", failure: "Failure" }[outcome];

  const flavor = await renderTemplate(ROLL_CARD, {
    actorName: actor.name,
    label,
    natural,
    rawTarget,
    finalTarget,
    modifier: numericModifier,
    modifierLabel: numericModifier > 0 ? `+${numericModifier}` : String(numericModifier),
    hasModifier: numericModifier !== 0,
    outcome,
    status: localize(`HOLYSHEET.Roll.${statusKey}`)
  });

  // Les flags restent identiques a la 0.2.x (des macros ou modules peuvent les lire).
  return roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor,
    flags: {
      [SYSTEM_ID]: { label, rawTarget, finalTarget, modifier: numericModifier, natural, success, critical, fumble }
    }
  });
}
