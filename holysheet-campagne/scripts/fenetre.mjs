/** Fenêtre d'import : association, liste à cocher, résultat. */
import { documentDe } from './conversion.mjs';
import { dejaImporte, ID, importer, nomCopie } from './importeur.mjs';
import { application, ErreurLien, fichier } from './source.mjs';

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;
const t = (cle, donnees = {}) => game.i18n.format(`HSC.${cle}`, donnees);
const ICONES = { perso: 'fa-user', avance: 'fa-user-shield', lieu: 'fa-landmark', objet: 'fa-gem', histoire: 'fa-feather-pointed', quete: 'fa-scroll' };

export class FenetreImport extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: 'holysheet-campagne-import',
    classes: ['holysheet', ID],
    window: { title: 'HSC.Titre', icon: 'fa-solid fa-map-location-dot', resizable: true },
    position: { width: 560, height: 'auto' },
    actions: {
      associer: FenetreImport.#associer,
      actualiser: FenetreImport.#actualiser,
      oublier: FenetreImport.#oublier,
      fichier: FenetreImport.#fichier,
      importer: FenetreImport.#importer,
      montrer: FenetreImport.#montrer,
    },
  };

  static PARTS = { corps: { template: `modules/${ID}/templates/import.hbs`, scrollable: ['.hsc-liste'] } };

  #source = null;
  #paquet = null;
  #erreur = '';
  #faits = []; // documents créés par le dernier import
  #occupe = false;
  #attente = true; // première réponse de l'application

  /** La fenêtre s'ouvre tout de suite : le navigateur peut demander une permission avant la réponse. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener('change', () => this.#compter());
    if (!context.code) return;
    await this.#lire(application(context.code));
    this.#attente = false;
    this.render();
  }

  /** Lit la liste. En cas d'échec, garde le message à afficher. */
  async #lire(source) {
    this.#erreur = '';
    try {
      this.#paquet = await source.paquet();
      this.#source = source;
      return true;
    } catch (e) {
      this.#paquet = this.#source = null;
      this.#erreur = e instanceof ErreurLien ? t(`Erreur.${e.cle}`) : e.message;
      if (!(e instanceof ErreurLien)) console.error(`${ID} |`, e);
      return false;
    }
  }

  async _prepareContext() {
    const p = this.#paquet, code = game.settings.get(ID, 'code');
    return {
      erreur: this.#erreur,
      code,
      attente: !!code && this.#attente,
      campagne: p?.campagne.nom,
      liste: !!p,
      elements: p?.elements.map((e) => ({ id: e.id, nom: e.nom, icone: ICONES[e.type], detail: [...new Set([t(`Type.${e.type}`), t(`Document.${documentDe(e.type)}`)])].join(' · '), existe: !!dejaImporte(p.campagne, e) })),
      faits: this.#faits.map((d) => ({ uuid: d.uuid, nom: d.name })),
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.querySelector('[name=code]')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); FenetreImport.#associer.call(this); } });
    const tout = this.element.querySelector('[name=tout]');
    tout?.addEventListener('change', () => { for (const c of this.#cases()) c.checked = tout.checked; });
    this.#compter();
  }
  #cases() { return [...this.element.querySelectorAll('[name=fiche]')]; }
  #compter() {
    const b = this.element.querySelector('[data-action=importer]');
    if (!b) return;
    const cases = this.#cases(), n = cases.filter((c) => c.checked).length;
    b.disabled = !n || this.#occupe;
    b.querySelector('span').textContent = n ? t('Importer', { n }) : t('RienDeCoche');
    const tout = this.element.querySelector('[name=tout]');
    tout.checked = n === cases.length;
    tout.indeterminate = n > 0 && n < cases.length;
  }

  static async #associer() {
    const code = this.element.querySelector('[name=code]').value.trim();
    if (!code) return;
    this.#attente = false;
    // Un code juste est retenu même si aucune campagne n'est encore ouverte dans l'application.
    if (await this.#lire(application(code)) || this.#erreur === t('Erreur.Campagne')) await game.settings.set(ID, 'code', code);
    this.render();
  }
  static async #actualiser() {
    this.#faits = [];
    await this.#lire(this.#source ?? application(game.settings.get(ID, 'code')));
    this.render();
  }
  static async #oublier() {
    await game.settings.set(ID, 'code', '');
    this.#paquet = this.#source = null;
    this.#attente = false;
    this.#erreur = '';
    this.#faits = [];
    this.render();
  }
  static #fichier() {
    const choix = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    choix.addEventListener('change', async () => {
      this.#faits = [];
      try { await this.#lire(await fichier(choix.files[0])); } catch (e) { this.#erreur = e instanceof ErreurLien ? t(`Erreur.${e.cle}`) : e.message; }
      this.render();
    });
    choix.click();
  }
  static async #montrer(_, cible) {
    (await fromUuid(cible.dataset.uuid))?.sheet.render({ force: true });
  }

  static async #importer() {
    if (this.#occupe) return;
    const paquet = this.#paquet, choisies = new Set(this.#cases().filter((c) => c.checked).map((c) => c.value));
    const anciens = paquet.elements.filter((e) => choisies.has(e.id)).map((e) => dejaImporte(paquet.campagne, e)).filter(Boolean);
    if (anciens.length && !await this.#prevenir(anciens)) return;

    this.#occupe = true;
    this.#compter();
    const texte = this.element.querySelector('[data-action=importer] span');
    texte.textContent = t('Images');
    try {
      const { faits, echecs } = await importer(this.#source, paquet, choisies, (i, n) => { texte.textContent = t('EnCours', { i: i + 1, n }); });
      this.#faits = faits.map(({ doc }) => doc);
      const importes = new Set(faits.map(({ e }) => e.id));
      paquet.elements = paquet.elements.filter((e) => !importes.has(e.id));
      this.#erreur = echecs.map(({ e, erreur }) => t('Erreur.Fiche', { nom: e.nom, raison: erreur.message })).join(' ');
      if (faits.length) ui.notifications.info(t('Fini', { n: faits.length }));
    } catch (e) {
      console.error(`${ID} |`, e);
      this.#erreur = e instanceof ErreurLien ? t(`Erreur.${e.cle}`) : e.message;
    } finally {
      this.#occupe = false;
      this.render();
    }
  }
  #prevenir(anciens) {
    const contenu = document.createElement('div');
    const p = Object.assign(document.createElement('p'), { textContent: t('Remplacer.Texte', { n: anciens.length }) });
    const ul = document.createElement('ul');
    ul.append(...anciens.map((d) => Object.assign(document.createElement('li'), { textContent: `${d.name} → ${nomCopie(d)}` })));
    contenu.append(p, ul);
    return DialogV2.confirm({
      classes: ['holysheet', ID],
      window: { title: 'HSC.Remplacer.Titre', icon: 'fa-solid fa-clone' },
      content: contenu,
      yes: { label: 'HSC.Remplacer.Oui' },
      no: { label: 'HSC.Annuler' },
      rejectClose: false,
    });
  }
}
