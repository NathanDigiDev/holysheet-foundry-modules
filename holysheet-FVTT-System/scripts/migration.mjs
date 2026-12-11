import { SCHEMA_VERSION, SYSTEM_ID } from "./config.mjs";

/**
 * Migrations de donnees du monde, executees une seule fois par le MJ au
 * chargement. Chaque entree porte le numero de version qu'elle atteint.
 *
 * 0.3.0 (schema 1) : AUCUNE transformation. La mise a jour 0.3.0 ne renomme
 * ni ne supprime aucun champ : les personnages, PNJ, objets et reglages de la
 * 0.2.x sont relus tels quels. On pose seulement le compteur de version.
 */
const MIGRATIONS = [
  { version: 1, run: async () => {} }
];

export async function runMigrations() {
  if (!game.user?.isGM) return;

  const current = Number(game.settings.get(SYSTEM_ID, "schemaVersion") ?? 0);
  if (current >= SCHEMA_VERSION) return;

  const pending = MIGRATIONS.filter((migration) => migration.version > current);
  try {
    for (const migration of pending) {
      console.log(`HolySheet | Migration vers le schema ${migration.version}`);
      await migration.run();
      await game.settings.set(SYSTEM_ID, "schemaVersion", migration.version);
    }
  } catch (error) {
    console.error("HolySheet | Echec de migration", error);
    ui.notifications.error(game.i18n.localize("HOLYSHEET.Migration.Failed"), { permanent: true });
  }
}
