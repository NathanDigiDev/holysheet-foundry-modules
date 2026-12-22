/**
 * HolySheet Voyage maritime — point d'entrée ES Module.
 *
 * La traversée se joue comme un jeu de plateau sur une scène Foundry classique
 * (carte en fond, grille hexagonale native). Le MJ coche « Voyage maritime »
 * dans la configuration de la scène ; tout le reste vit dans voyage.js.
 */

import { MODULE_ID, SOCKET, registerVoyageHooks, onVoyageSocket, voyageState, resetVoyage } from "./voyage.js";

Hooks.once("init", () => {
  registerVoyageHooks();
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { state: voyageState, reset: resetVoyage };
});

Hooks.once("ready", () => {
  game.socket.on(SOCKET, (data) => {
    // Le canal est ouvert à tous les clients : on ignore tout message malformé.
    if (!data || typeof data !== "object" || typeof data.action !== "string") return;
    if (data.action.startsWith("voy-")) onVoyageSocket(data);
  });
});
