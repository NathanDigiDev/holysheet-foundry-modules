/** HolySheet Campagne : importe les fiches de l'application Windows du même nom. */
import { FenetreImport } from './fenetre.mjs';
import { ID } from './importeur.mjs';

Hooks.once('init', () => {
  // Le code reste dans le navigateur du MJ : il n'est ni enregistré dans le monde ni visible des joueurs.
  game.settings.register(ID, 'code', { scope: 'client', config: false, type: String, default: '' });
  game.settings.registerMenu(ID, 'import', {
    name: 'HSC.Titre', label: 'HSC.Ouvrir', hint: 'HSC.Aide', icon: 'fa-solid fa-map-location-dot', type: FenetreImport, restricted: true,
  });
});
