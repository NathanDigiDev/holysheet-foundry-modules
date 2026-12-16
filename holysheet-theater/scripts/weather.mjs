/**
 * HolySheet Theater — catégorie « Effets de scène » (barre d'outils de gauche).
 *
 * V1 = météo NATIVE uniquement (décision du 15 déc. 2026) : on ne code aucun
 * moteur de particules, on pilote le champ `weather` de la scène, exactement
 * comme le menu « Effet météo » de la configuration de scène. La liste vient de
 * `CONFIG.weatherEffects`, donc elle suit ce que le cœur (ou un autre module)
 * y déclare.
 *
 * Chaque météo est une bascule (une seule active à la fois, puisque la scène
 * n'en a qu'une) ; « Aucune météo » est un bouton qui arrête tout.
 */

import { EFFECTS_CONTROL, THEATER_CONTROL, localize } from "./constants.mjs";

const NONE = "none";

const ICONS = {
  [NONE]: "fa-ban",
  leaves: "fa-leaf",
  autumnLeaves: "fa-leaf",
  rain: "fa-cloud-rain",
  rainStorm: "fa-cloud-showers-heavy",
  fog: "fa-smog",
  snow: "fa-snowflake",
  blizzard: "fa-icicles"
};

const toolName = (key) => `hst-weather-${key}`;

function currentWeather() {
  return canvas?.scene?.weather || NONE;
}

/**
 * Retour utilisateur du 15 déc. : après le choix d'une météo, la barre
 * revenait sur les Jetons. Lu dans le code de Foundry v14.371 : changer
 * `scene.weather` redessine tout le plateau (documents/scene.mjs), et au
 * redessin le dernier calque interactif (souvent Jetons) reprend la main.
 * On note donc au démontage si une de nos catégories était ouverte, et on la
 * rouvre quand le plateau est prêt.
 */
let reopen = null;
const OUR_CONTROLS = [EFFECTS_CONTROL, THEATER_CONTROL];

export function onCanvasTearDown() {
  const name = ui.controls?.control?.name;
  reopen = game.user.isGM && OUR_CONTROLS.includes(name) ? name : null;
}

export function onCanvasReady() {
  if (!reopen) return;
  const control = reopen;
  reopen = null;
  setTimeout(() => ui.controls?.activate({ control })?.catch?.(() => null), 0);
}

async function setWeather(key) {
  const scene = canvas?.scene;
  if (!game.user.isGM || !scene) return;
  const value = key === NONE ? "" : key;
  if ((scene.weather || "") === value) return;
  await scene.update({ weather: value });
}

/**
 * Les météos sont des BASCULES (et « Aucune » un bouton), pas des outils
 * exclusifs : Foundry mémorise le dernier outil exclusif d'une catégorie et
 * rappelle son onChange à chaque ouverture, ce qui pouvait recopier la météo
 * d'une scène sur une autre. Une bascule, elle, ne se déclenche qu'au clic,
 * et son état est recalculé à chaque redessin.
 */
export function onGetSceneControlButtons(controls) {
  if (!game.user.isGM) return;
  const current = currentWeather();

  const tools = {
    [toolName(NONE)]: {
      name: toolName(NONE),
      title: "HST.Effects.None",
      icon: `fa-solid ${ICONS[NONE]}`,
      order: 0,
      button: true,
      onChange: () => setWeather(NONE)
    }
  };

  Object.entries(CONFIG.weatherEffects ?? {}).forEach(([key, cfg], i) => {
    tools[toolName(key)] = {
      name: toolName(key),
      title: localize(cfg?.label ?? key),
      icon: `fa-solid ${ICONS[key] ?? "fa-cloud"}`,
      order: i + 1,
      toggle: true,
      active: key === current,
      onChange: (_event, active) => {
        if (active) setWeather(key);
        else if (currentWeather() === key) setWeather(NONE);
      }
    };
  });

  controls[EFFECTS_CONTROL] = {
    name: EFFECTS_CONTROL,
    title: "HST.Effects.Title",
    icon: "fa-solid fa-cloud-sun-rain",
    // Même choix que holysheet-interactive-zones : un calque neutre, pour que
    // l'ouverture de la catégorie ne change pas ce qu'on peut sélectionner.
    layer: "controls",
    visible: true,
    order: 95,
    tools
  };
}
