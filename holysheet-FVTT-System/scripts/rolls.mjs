import { clampPercent, SYSTEM_ID } from "./config.mjs";
import { localize, renderTemplate } from "./utils.mjs";

const ROLL_CARD = `systems/${SYSTEM_ID}/templates/chat/roll-card.hbs`;
/**
 * Jet direct depuis la fiche : plus de fenetre ni de bonus permanent.
 * Garde ce nom pour les macros existantes ; `modifier` reste accepte (API).
 */
export function promptRollD100({ actor, label, target, modifier = 0 }) {
  return rollD100({ actor, label, target, modifier });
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
