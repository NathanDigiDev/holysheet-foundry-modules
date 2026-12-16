/**
 * HolySheet Theater — point d'entrée.
 *
 * - Sidebar droite (MJ) : onglet natif « Théâtre », sous Acteurs → jeux d'illustrations par acteur.
 * - Plateau : on glisse un jeu sur la carte → tuile du personnage (Neutre).
 * - Clic droit sur un personnage → roue d'expressions (MJ, ou joueur propriétaire).
 * - Survol → nom du personnage.
 * - Barre de gauche (MJ) : catégorie « Théâtre » → déplacer / redimensionner les personnages ;
 *   catégorie « Effets de scène » → météo native.
 */

import { MODULE_ID, SOCKET, DRAG_TYPE } from "./constants.mjs";
import { placeActor, placeTroupe, onSocket, onUpdateTile } from "./stage.mjs";
import { registerTroupeSetting, getTroupe } from "./troupes.mjs";
import { setupInteraction } from "./interaction.mjs";
import { onGetSceneControlButtons, onCanvasReady, onCanvasTearDown } from "./weather.mjs";
import { onGetTheaterControls, setupMover } from "./mover.mjs";
import { registerTheaterTab, refreshTheaterTab } from "./theater-tab.mjs";

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "portraitHeight", {
    name: "HST.Settings.Height.Name",
    hint: "HST.Settings.Height.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 1, max: 12, step: 0.5 },
    default: 4
  });

  // Troupes : la liste suit les changements, y compris faits par un autre MJ.
  registerTroupeSetting(() => refreshTheaterTab());

  foundry.applications.handlebars.loadTemplates([
    `modules/${MODULE_ID}/templates/theater-tab.hbs`,
    `modules/${MODULE_ID}/templates/set-editor.hbs`
  ]);
});

// Onglet natif : à déclarer avant la création de ui.* (qui suit « setup »).
Hooks.once("setup", registerTheaterTab);

Hooks.once("ready", () => {
  game.socket.on(SOCKET, onSocket);
  setupInteraction();
  setupMover();
});

Hooks.on("getSceneControlButtons", onGetTheaterControls);
Hooks.on("getSceneControlButtons", onGetSceneControlButtons);
Hooks.on("canvasTearDown", onCanvasTearDown);
Hooks.on("canvasReady", onCanvasReady);
Hooks.on("updateTile", onUpdateTile);

// Dépôt d'un jeu depuis la fenêtre Théâtre sur le plateau.
Hooks.on("dropCanvasData", (_canvas, data) => {
  if (data?.type !== DRAG_TYPE) return;
  if (!game.user.isGM) return false;
  const point = {
    x: Number(data.x ?? canvas.mousePosition?.x ?? 0),
    y: Number(data.y ?? canvas.mousePosition?.y ?? 0)
  };
  if (data.troupeId) {
    const troupe = getTroupe(data.troupeId);
    if (troupe) placeTroupe(troupe.members, point, troupe.name).then((tiles) => {
      if (!tiles.length) ui.notifications.warn(game.i18n.localize("HST.Troupe.EmptyDrop"));
    });
  } else {
    placeActor(data.actorId, point);
  }
  return false;
});

// La liste des jeux suit les modifications des acteurs (jeu créé, modifié, supprimé, renommé).
Hooks.on("updateActor", (_actor, changes) => {
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) || "name" in changes) refreshTheaterTab();
});
Hooks.on("deleteActor", () => refreshTheaterTab());
