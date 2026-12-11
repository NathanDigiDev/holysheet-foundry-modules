/**
 * Calculs de monnaies (inchanges depuis la 0.2.x, sortis de la fiche).
 * Les monnaies liees (taux + "equivalent a") forment des groupes convertibles.
 */

export function getCurrencyComponents(currencies) {
  const byKey = new Map(currencies.map((currency) => [currency.key, currency]));
  const links = new Map(currencies.map((currency) => [currency.key, new Set()]));

  for (const currency of currencies) {
    const parent = currency.equivalentTo;
    const rate = Number(currency.rate ?? 0);
    if (!parent || !rate || !byKey.has(parent)) continue;
    links.get(currency.key)?.add(parent);
    links.get(parent)?.add(currency.key);
  }

  const visited = new Set();
  const components = [];
  for (const currency of currencies) {
    if (visited.has(currency.key)) continue;
    const stack = [currency.key];
    const component = [];
    visited.add(currency.key);
    while (stack.length) {
      const key = stack.pop();
      const current = byKey.get(key);
      if (current) component.push(current);
      for (const neighbor of links.get(key) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        stack.push(neighbor);
      }
    }
    components.push(component);
  }
  return components;
}

export function getCurrencyWeights(currencies) {
  const weights = Object.fromEntries(currencies.map((currency) => [currency.key, 1]));
  for (let pass = 0; pass < currencies.length; pass += 1) {
    for (const currency of currencies) {
      const rate = Number(currency.rate ?? 0);
      const parent = currency.equivalentTo;
      if (!parent || !(parent in weights) || !rate) continue;
      weights[parent] = Math.max(weights[parent], (weights[currency.key] ?? 1) * rate);
    }
  }
  return weights;
}

function getCurrencyTotal(currencies, weights) {
  return currencies.reduce((total, currency) => total + (Number(currency.amount ?? 0) * (weights[currency.key] ?? 1)), 0);
}

function getCurrencyUpdateFromTotal(currencies, weights, total) {
  const sorted = [...currencies].sort((a, b) => (weights[b.key] ?? 1) - (weights[a.key] ?? 1));
  const update = {};
  let remaining = Math.max(0, Math.floor(total));
  for (const currency of sorted) {
    const weight = Math.max(1, Math.floor(weights[currency.key] ?? 1));
    const amount = Math.floor(remaining / weight);
    remaining -= amount * weight;
    update[`system.currencies.${currency.key}.amount`] = amount;
  }
  return update;
}

/**
 * Calcule la mise a jour d'acteur pour un ajout/retrait de monnaie.
 * @param {object[]} currencies - monnaies avec `amount` courant de l'acteur
 * @param {Record<string, number>} amounts - montants saisis par cle
 * @param {"add"|"subtract"} operation
 * @returns {object|null} null si fonds insuffisants
 */
export function getCurrencyAdjustmentUpdate(currencies, amounts, operation) {
  const update = {};
  const adjustmentOf = (currency) => Math.max(0, Math.floor(Number(amounts[currency.key]) || 0));
  const pathOf = (currency) => `system.currencies.${currency.key}.amount`;

  // Ajout : chaque monnaie recoit exactement le montant saisi, sans conversion
  // (ajouter 2 credits ne doit pas transformer 10 cuivres en 1 or).
  if (operation === "add") {
    for (const currency of currencies) {
      const adjustment = adjustmentOf(currency);
      if (adjustment) update[pathOf(currency)] = Math.floor(Number(currency.amount ?? 0)) + adjustment;
    }
    return update;
  }

  // Retrait payable monnaie par monnaie : on retire tel quel, sans conversion.
  if (currencies.every((currency) => Number(currency.amount ?? 0) >= adjustmentOf(currency))) {
    for (const currency of currencies) {
      const adjustment = adjustmentOf(currency);
      if (adjustment) update[pathOf(currency)] = Math.floor(Number(currency.amount ?? 0)) - adjustment;
    }
    return update;
  }

  // Sinon il faut « faire la monnaie » : on passe par le total de chaque groupe
  // de monnaies liees (comportement de la 0.2.x), ce qui redistribue le groupe.
  // Seuls les groupes ou un montant a ete saisi sont touches.
  for (const component of getCurrencyComponents(currencies)) {
    if (!component.some((currency) => adjustmentOf(currency) > 0)) continue;
    if (component.length === 1) {
      const currency = component[0];
      const current = Number(currency.amount ?? 0);
      const adjustment = Math.max(0, Number(amounts[currency.key]) || 0);
      const next = operation === "add" ? current + adjustment : current - adjustment;
      if (next < 0) return null;
      update[`system.currencies.${currency.key}.amount`] = Math.floor(next);
      continue;
    }

    const weights = getCurrencyWeights(component);
    const currentTotal = getCurrencyTotal(component, weights);
    const adjustmentTotal = component.reduce((total, currency) => {
      const amount = Math.max(0, Number(amounts[currency.key]) || 0);
      return total + (amount * (weights[currency.key] ?? 1));
    }, 0);
    const nextTotal = operation === "add" ? currentTotal + adjustmentTotal : currentTotal - adjustmentTotal;
    if (nextTotal < 0) return null;
    Object.assign(update, getCurrencyUpdateFromTotal(component, weights, nextTotal));
  }
  return update;
}

/** Convertit les petites monnaies liees vers les plus grosses. */
export function getCurrencyNormalizeUpdate(currencies) {
  const update = {};
  for (const component of getCurrencyComponents(currencies)) {
    if (component.length <= 1) continue;
    const weights = getCurrencyWeights(component);
    Object.assign(update, getCurrencyUpdateFromTotal(component, weights, getCurrencyTotal(component, weights)));
  }
  return update;
}
