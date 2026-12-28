/** D'où viennent les fiches : l'application ouverte sur ce PC, ou un fichier exporté. */
const ADRESSE = 'http://127.0.0.1:30917';
const VERSION = 1;

/** Erreur à montrer au MJ : « cle » est une clé de traduction. */
export class ErreurLien extends Error {
  constructor(cle) { super(cle); this.cle = cle; }
}

function verifier(paquet) {
  if (paquet?.format !== 'holysheet-campagne' || !Array.isArray(paquet.elements)) throw new ErreurLien('Fichier');
  if (paquet.version !== VERSION) throw new ErreurLien('Version');
  return paquet;
}

export function application(code) {
  const demander = async (chemin, options = {}) => {
    let r;
    try {
      // Depuis un site en ligne, le navigateur demande au MJ la permission de joindre ce PC.
      r = await fetch(ADRESSE + chemin, { ...options, headers: { Authorization: `Bearer ${code}` }, targetAddressSpace: 'loopback' });
    } catch { throw new ErreurLien('Injoignable'); }
    if (r.ok) return r;
    throw new ErreurLien({ 401: 'Code', 409: 'Campagne' }[r.status] ?? 'Reponse');
  };
  return {
    paquet: async () => verifier(await (await demander('/liste')).json()),
    image: async (src) => (await demander(`/image?src=${encodeURIComponent(src)}`)).blob(),
    terminer: (campagne, ids) => demander('/importees', { method: 'POST', body: JSON.stringify({ campagne, ids }) }),
  };
}

export async function fichier(f) {
  let contenu;
  try { contenu = JSON.parse(await f.text()); } catch { throw new ErreurLien('Fichier'); }
  const { images = {}, ...paquet } = verifier(contenu);
  return {
    paquet: async () => paquet,
    image: async (src) => {
      const [, type, base64] = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(images[src]) ?? [];
      if (!type) throw new ErreurLien('Fichier');
      return new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type });
    },
    terminer: async () => {},
  };
}
