/**
 * HolySheet - Connexion Dracofungus
 *
 * Habille l'écran de connexion (/join) du monde où le module est activé.
 *
 * Principe : on NE remplace PAS le formulaire natif de Foundry. On le garde
 * (masqué) et on pose par-dessus notre propre interface. Au clic sur
 * « Entrer », on recopie le joueur choisi et le mot de passe dans les champs
 * natifs (select[name=userid], input[name=password]) puis on soumet le
 * formulaire natif avec son bouton « join ». Toute la logique de connexion
 * (vérification du mot de passe, redirection, erreurs) reste donc celle de
 * Foundry : si une version future change l'écran, le pire cas est de
 * retomber sur l'écran classique, jamais de bloquer la connexion.
 *
 * Pourquoi pas de hook (init/ready) : sur la vue « join », Foundry ne lance
 * pas le cycle de jeu complet. On attend simplement que le formulaire natif
 * soit dans la page (MutationObserver), quelle que soit la façon dont il est
 * rendu.
 */

const MODULE_ID = "holysheet-dracofungus-login";

// Textes de secours : les fichiers lang/ ne sont pas forcément chargés sur
// l'écran de connexion, donc on embarque les deux langues ici aussi.
const FALLBACK = {
  fr: {
    Subtitle: "Le grimoire s'ouvre. Qui ose en tourner les pages ?",
    ChooseWho: "Qui êtes-vous ?",
    GameMaster: "Maître du jeu",
    AlreadyIn: "déjà en jeu",
    Password: "Mot de passe",
    Enter: "Entrer",
    NoUser: "Choisissez d'abord votre personnage.",
    NextSession: "Prochaine session",
    Classic: "Écran classique",
    BackToImmersive: "Revenir à l'écran Dracofungus"
  },
  en: {
    Subtitle: "The grimoire opens. Who dares to turn its pages?",
    ChooseWho: "Who are you?",
    GameMaster: "Game Master",
    AlreadyIn: "already playing",
    Password: "Password",
    Enter: "Enter",
    NoUser: "Choose your character first.",
    NextSession: "Next session",
    Classic: "Classic screen",
    BackToImmersive: "Back to the Dracofungus screen"
  }
};

function lang() {
  const l = globalThis.game?.i18n?.lang ?? document.documentElement.lang ?? navigator.language ?? "fr";
  return String(l).toLowerCase().startsWith("en") ? "en" : "fr";
}

function t(key) {
  const full = `DFGLOGIN.${key}`;
  try {
    const s = globalThis.game?.i18n?.localize?.(full);
    if (s && s !== full) return s;
  } catch (_) { /* i18n pas prêt sur cet écran */ }
  return FALLBACK[lang()][key] ?? key;
}

/** Petit utilitaire de création d'élément (textContent, jamais innerHTML). */
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

function isJoinView() {
  if (globalThis.game?.view) return game.view === "join";
  return /\/join\/?$/.test(location.pathname);
}

function findNativeForm() {
  return document.querySelector('select[name="userId"], select[name="userid"]')?.closest("form") ?? null;
}

/** Lit les joueurs dans le <select> natif, complétés par game.users si dispo. */
function readUsers(select) {
  const users = [];
  for (const opt of select.options) {
    if (!opt.value) continue;
    const doc = globalThis.game?.users?.get?.(opt.value);
    const role = doc?.role ?? 0;
    users.push({
      id: opt.value,
      name: (doc?.name ?? opt.textContent ?? "").trim(),
      avatar: doc?.avatar || null,
      isGM: role >= 4,
      active: opt.disabled || !!doc?.active
    });
  }
  // Joueurs d'abord, MJ à la fin.
  return users.sort((a, b) => Number(a.isGM) - Number(b.isGM));
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "?";
}

function worldInfo() {
  const w = globalThis.game?.world ?? {};
  let description = "";
  if (w.description) {
    const tmp = new DOMParser().parseFromString(String(w.description), "text/html");
    description = (tmp.body.textContent ?? "").trim();
  }
  let next = "";
  if (w.nextSession) {
    const d = new Date(w.nextSession);
    if (!Number.isNaN(d.getTime())) {
      next = new Intl.DateTimeFormat(lang() === "en" ? "en-GB" : "fr-FR", {
        weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit"
      }).format(d);
    }
  }
  return { title: w.title || "Dracofungus", description, next };
}

function buildCard(user) {
  const inputId = `dfg-user-${user.id}`;
  const portrait = user.avatar
    ? el("img", { class: "dfg-card__img", src: user.avatar, alt: "", loading: "lazy" })
    : el("span", { class: "dfg-card__initials", text: initials(user.name), "aria-hidden": "true" });

  const meta = el("span", { class: "dfg-card__meta" }, [
    el("span", { class: "dfg-card__name", text: user.name }),
    user.isGM ? el("span", { class: "dfg-card__tag", text: t("GameMaster") }) : null,
    user.active ? el("span", { class: "dfg-card__tag dfg-card__tag--busy", text: t("AlreadyIn") }) : null
  ]);

  const radio = el("input", {
    type: "radio", name: "dfg-user", id: inputId, value: user.id,
    class: "dfg-card__radio", disabled: user.active
  });

  return el("label", {
    class: `dfg-card${user.isGM ? " is-gm" : ""}${user.active ? " is-disabled" : ""}`,
    for: inputId
  }, [radio, el("span", { class: "dfg-card__portrait" }, portrait), meta]);
}

function buildSpores(count = 18) {
  const box = el("div", { class: "dfg-spores", "aria-hidden": "true" });
  for (let i = 0; i < count; i++) {
    const s = el("span", { class: "dfg-spore" });
    // Valeurs aléatoires passées en variables CSS : l'animation reste en CSS.
    s.style.setProperty("--x", `${Math.round(Math.random() * 100)}%`);
    s.style.setProperty("--size", `${(2 + Math.random() * 4).toFixed(1)}px`);
    s.style.setProperty("--dur", `${(14 + Math.random() * 16).toFixed(1)}s`);
    s.style.setProperty("--delay", `${(-Math.random() * 30).toFixed(1)}s`);
    s.style.setProperty("--drift", `${Math.round(Math.random() * 80 - 40)}px`);
    box.append(s);
  }
  return box;
}

function build(nativeForm) {
  if (document.querySelector(".dfg-login")) return;

  const select = nativeForm.querySelector('select[name="userId"], select[name="userid"]');
  const nativePw = nativeForm.querySelector('input[name="password"]');
  const nativeJoin = nativeForm.querySelector('button[name="join"]')
    ?? nativeForm.querySelector('button[type="submit"]');
  if (!select || !nativePw) return;

  const users = readUsers(select);
  const info = worldInfo();

  const error = el("p", { class: "dfg-error", role: "alert", "aria-live": "assertive" });
  const pwInput = el("input", {
    type: "password", id: "dfg-password", class: "dfg-input",
    autocomplete: "current-password", placeholder: "••••••••"
  });
  const submit = el("button", { type: "submit", class: "dfg-enter" }, [
    el("span", { text: t("Enter") })
  ]);
  const passBlock = el("div", { class: "dfg-pass" }, [
    el("label", { for: "dfg-password", class: "dfg-label", text: t("Password") }),
    pwInput,
    submit
  ]);

  const cards = el("div", { class: "dfg-cards", role: "radiogroup", "aria-label": t("ChooseWho") },
    users.map(buildCard));

  const form = el("form", { class: "dfg-form", autocomplete: "on" }, [
    el("h2", { class: "dfg-label dfg-label--section", text: t("ChooseWho") }),
    cards,
    passBlock,
    error
  ]);

  const footerBits = [];
  if (info.next) {
    footerBits.push(el("p", { class: "dfg-next" }, [
      el("span", { class: "dfg-next__label", text: t("NextSession") }),
      el("span", { class: "dfg-next__date", text: info.next })
    ]));
  }
  if (info.description) {
    footerBits.push(el("p", { class: "dfg-desc", text: info.description }));
  }
  const classicBtn = el("button", { type: "button", class: "dfg-classic", text: t("Classic") });
  footerBits.push(classicBtn);

  const panel = el("div", { class: "dfg-panel" }, [
    el("header", { class: "dfg-head" }, [
      el("h1", { class: "dfg-title", text: info.title }),
      el("div", { class: "dfg-rule", "aria-hidden": "true" }),
      el("p", { class: "dfg-subtitle", text: t("Subtitle") })
    ]),
    form,
    el("footer", { class: "dfg-foot" }, footerBits)
  ]);

  const root = el("section", { class: "dfg-login", "aria-label": info.title }, [
    el("div", { class: "dfg-bg", "aria-hidden": "true" }),
    el("div", { class: "dfg-veil", "aria-hidden": "true" }),
    el("div", { class: "dfg-glow", "aria-hidden": "true" }),
    buildSpores(),
    panel
  ]);

  const backBtn = el("button", { type: "button", class: "dfg-back", text: t("BackToImmersive") });

  // --- Comportements ---------------------------------------------------------

  const setError = msg => { error.textContent = msg ?? ""; root.classList.toggle("has-error", !!msg); };

  cards.addEventListener("change", ev => {
    if (ev.target?.name !== "dfg-user") return;
    form.classList.add("has-user");
    for (const c of cards.querySelectorAll(".dfg-card")) {
      c.classList.toggle("is-selected", c.querySelector("input")?.checked);
    }
    setError("");
    // Laisse le temps au champ d'apparaître avant de lui donner le focus.
    requestAnimationFrame(() => pwInput.focus());
  });

  form.addEventListener("submit", ev => {
    ev.preventDefault();
    const chosen = form.querySelector('input[name="dfg-user"]:checked');
    if (!chosen) return setError(t("NoUser"));
    setError("");
    select.value = chosen.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    nativePw.value = pwInput.value;
    nativePw.dispatchEvent(new Event("input", { bubbles: true }));
    root.classList.add("is-busy");
    if (nativeJoin && nativeJoin.form === nativeForm) nativeForm.requestSubmit(nativeJoin);
    else nativeForm.requestSubmit();
    // Si la connexion échoue, Foundry reste sur la page : on réactive.
    setTimeout(() => root.classList.remove("is-busy"), 2500);
  });

  // Recopie les erreurs de Foundry (notifications) dans notre zone d'erreur.
  const notifObserver = new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType === 1 && n.matches?.(".notification.error, .notification.warning")) {
        setError(n.textContent.trim());
        root.classList.remove("is-busy");
        pwInput.select();
      }
    }
  });
  const notifs = document.getElementById("notifications");
  if (notifs) notifObserver.observe(notifs, { childList: true, subtree: true });

  // Écran classique (retour à l'administration, mot de passe admin…).
  classicBtn.addEventListener("click", () => document.body.classList.add("dfg-off"));
  backBtn.addEventListener("click", () => document.body.classList.remove("dfg-off"));

  document.body.classList.add("dfg-on");
  document.body.append(root, backBtn);

  // Focus initial : la carte sélectionnable la plus probable.
  cards.querySelector("input:not([disabled])")?.focus({ preventScroll: true });
}

function start() {
  if (!isJoinView()) return;
  const tryBuild = () => {
    const f = findNativeForm();
    if (f) { build(f); return true; }
    return false;
  };
  if (tryBuild()) return;
  const obs = new MutationObserver(() => { if (tryBuild()) obs.disconnect(); });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 30000);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();

console.log(`${MODULE_ID} | chargé (vue : ${globalThis.game?.view ?? location.pathname})`);
