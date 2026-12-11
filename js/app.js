import { store, save } from './store.js';
import {
  Session,
  applyResult,
  pickCards,
  deckCounts,
  status,
  isDue,
  isMastered,
  newCard,
  checkAnswer,
  parseImport,
  startOfDay,
  MAX_LEVEL,
  level,
  recall,
  stability,
  Rating,
  RECOVERY_SESSIONS,
} from './srs.js';

const app = document.getElementById('app');

// ——— utilitaires ———

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function when(t) {
  const days = Math.round((startOfDay(t) - startOfDay()) / 864e5);
  if (days <= 0) return 'aujourd’hui';
  if (days === 1) return 'demain';
  if (days < 31) return `dans ${days} j`;
  if (days < 365) return `dans ${Math.round(days / 30)} mois`;
  return 'dans 1 an +';
}

const LANGS = [
  ['en-GB', 'Anglais'],
  ['en-US', 'Anglais (US)'],
  ['es-ES', 'Espagnol'],
  ['de-DE', 'Allemand'],
  ['it-IT', 'Italien'],
  ['pt-PT', 'Portugais'],
  ['pt-BR', 'Portugais (BR)'],
  ['nl-NL', 'Néerlandais'],
  ['ru-RU', 'Russe'],
  ['ar-SA', 'Arabe'],
  ['zh-CN', 'Chinois'],
  ['ja-JP', 'Japonais'],
  ['ko-KR', 'Coréen'],
  ['fr-FR', 'Français'],
];
const langOptions = (sel) =>
  LANGS.map(([v, l]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${l}</option>`).join('');

function speak(text, lang) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === lang);
  if (voice) u.voice = voice;
  u.rate = 0.95;
  speechSynthesis.speak(u);
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    el.classList.remove('in');
    setTimeout(() => el.remove(), 300);
  }, 2200);
}

// Barre de répartition : ratés / en cours / acquis / nouveaux
function meter(deck) {
  const c = deckCounts(deck);
  if (!c.total) return '<div class="meter empty"></div>';
  const seg = (n, cls) => (n ? `<span class="${cls}" style="flex:${n}"></span>` : '');
  return `<div class="meter" role="img" aria-label="${c.failing} ratés, ${c.learned} réussis, ${c.new} nouveaux">
    ${seg(c.failing, 'm-fail')}${seg(c.learned - c.mastered, 'm-learn')}${seg(c.mastered, 'm-master')}${seg(c.new, 'm-new')}
  </div>`;
}

function levelDots(card) {
  const n = level(card);
  let s = '';
  for (let i = 1; i <= MAX_LEVEL; i++) s += `<i class="${i <= n ? 'on' : ''}"></i>`;
  return `<span class="dots" title="Mémoire stable environ ${days(stability(card))}">${s}</span>`;
}

const pct = (r) => `${Math.round(r * 100)} %`;

function days(n) {
  const d = Math.max(Math.round(n), 1);
  if (d < 31) return `${d} j`;
  if (d < 365) return `${Math.round(d / 30)} mois`;
  return `${(d / 365).toFixed(1).replace('.0', '').replace('.', ',')} an`;
}

function memory(card) {
  const r = recall(card, Date.now(), store.settings.retention);
  return r == null ? '' : `<span class="mem" title="Probabilité estimée de t’en souvenir aujourd’hui">${pct(r)}</span>`;
}

// ——— routeur ———

const routes = [
  [/^#?\/?$/, home],
  [/^#\/deck\/([\w]+)$/, deckView],
  [/^#\/study\/([\w]+)\/(learn|failing|all)$/, studyStart],
  [/^#\/settings$/, settingsView],
  [/^#\/quizlet\/([\w-]+)$/, quizletImport],
];

let leaveStudy = null;

function route() {
  if (leaveStudy) leaveStudy();
  leaveStudy = null;
  const h = location.hash || '#/';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      fn(...m.slice(1));
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', route);

// ——— accueil ———

function home() {
  document.title = 'Carnet';
  const decks = store.decks;
  const due = decks.reduce((n, d) => n + deckCounts(d).due, 0);
  const failing = decks.reduce((n, d) => n + deckCounts(d).failing, 0);
  const streak = store.streak();
  const today = store.today();

  app.innerHTML = `
  <header class="top">
    <h1 class="wordmark">Carnet</h1>
    <a class="icon-btn" href="#/settings" aria-label="Réglages">${icon('settings')}</a>
  </header>

  <section class="ledger">
    <div><span class="num">${due}</span><span class="lbl">à réviser</span></div>
    <div><span class="num ${failing ? 'fail' : ''}">${failing}</span><span class="lbl">ratés</span></div>
    <div><span class="num">${today.n}</span><span class="lbl">réponses auj.</span></div>
    <div><span class="num">${streak}</span><span class="lbl">${streak > 1 ? 'jours d’affilée' : 'jour d’affilée'}</span></div>
  </section>

  <div class="section-head">
    <h2>Paquets</h2>
    <button class="btn ghost small" data-action="new-deck">${icon('plus')} Nouveau</button>
  </div>

  <ul class="decks">
    ${
      decks.length
        ? decks
            .map((d) => {
              const c = deckCounts(d);
              const bits = [plural(c.total, 'mot', 'mots')];
              if (c.due) bits.push(`<b>${c.due} à réviser</b>`);
              if (c.failing) bits.push(`<b class="fail">${plural(c.failing, 'raté', 'ratés')}</b>`);
              if (c.new) bits.push(plural(c.new, 'nouveau', 'nouveaux'));
              return `<li><a href="#/deck/${d.id}" class="deck">
                <span class="deck-name">${esc(d.name)}</span>
                <span class="deck-meta">${bits.join(' · ')}</span>
                ${meter(d)}
              </a></li>`;
            })
            .join('')
        : `<li class="empty">Aucun paquet pour l’instant. Crée-en un pour commencer.</li>`
    }
  </ul>
  `;
}

// ——— paquet ———

let deckTab = 'all';

function deckView(id) {
  const deck = store.deck(id);
  if (!deck) return (location.hash = '#/');
  document.title = `${deck.name} — Carnet`;
  const c = deckCounts(deck);
  const s = store.settings;
  const learnCount = Math.min(c.due, s.sessionSize) + Math.min(c.new, Math.max(s.sessionSize - c.due, 0));

  const lists = {
    all: deck.cards,
    failing: deck.cards.filter((x) => x.failing),
    learned: deck.cards.filter((x) => status(x) === 'learned'),
    new: deck.cards.filter((x) => !x.seen),
  };
  if (!lists[deckTab]) deckTab = 'all';
  const shown = [...lists[deckTab]].sort((a, b) =>
    deckTab === 'failing' ? b.lapses - a.lapses || b.wrong - a.wrong : b.createdAt - a.createdAt
  );

  const tab = (k, label) =>
    `<button role="tab" aria-selected="${deckTab === k}" data-action="tab" data-tab="${k}">${label} <span>${lists[k].length}</span></button>`;

  app.innerHTML = `
  <header class="top">
    <a class="icon-btn" href="#/" aria-label="Retour">${icon('back')}</a>
    <div class="top-actions">
      <button class="icon-btn" data-action="edit-deck" aria-label="Modifier le paquet">${icon('edit')}</button>
    </div>
  </header>

  <h1 class="title">${esc(deck.name)}</h1>
  ${meter(deck)}
  <p class="legend">
    <span><i class="m-fail"></i>Ratés ${c.failing}</span>
    <span><i class="m-learn"></i>Réussis ${c.learned - c.mastered}</span>
    <span><i class="m-master"></i>Acquis ${c.mastered}</span>
    <span><i class="m-new"></i>Nouveaux ${c.new}</span>
  </p>

  <section class="actions">
    <a class="btn primary big ${learnCount ? '' : 'disabled'}" href="${learnCount ? `#/study/${deck.id}/learn` : '#/deck/' + deck.id}">
      <span>Apprendre</span>
      <small>${learnCount ? `${plural(Math.min(c.due, s.sessionSize), 'révision', 'révisions')} · ${plural(Math.min(c.new, Math.max(s.sessionSize - c.due, 0)), 'nouveau', 'nouveaux')}` : c.total ? 'Rien à réviser aujourd’hui' : 'Ajoute des mots'}</small>
    </a>
    <div class="row">
      <a class="btn fail ${c.failing ? '' : 'disabled'}" href="${c.failing ? `#/study/${deck.id}/failing` : '#/deck/' + deck.id}">Revoir les ratés <b>${c.failing}</b></a>
      <a class="btn ${c.total ? '' : 'disabled'}" href="${c.total ? `#/study/${deck.id}/all` : '#/deck/' + deck.id}">Tout le paquet</a>
    </div>
    <div class="prefs">
      <div class="seg" role="group" aria-label="Mode">
        <button data-action="pref" data-k="mode" data-v="flip" aria-pressed="${s.mode === 'flip'}">Retourner</button>
        <button data-action="pref" data-k="mode" data-v="write" aria-pressed="${s.mode === 'write'}">Écrire</button>
      </div>
      <div class="seg" role="group" aria-label="Sens">
        <button data-action="pref" data-k="direction" data-v="term" aria-pressed="${s.direction === 'term'}">Mot → sens</button>
        <button data-action="pref" data-k="direction" data-v="def" aria-pressed="${s.direction === 'def'}">Sens → mot</button>
        <button data-action="pref" data-k="direction" data-v="mixed" aria-pressed="${s.direction === 'mixed'}">Mélangé</button>
      </div>
    </div>
  </section>

  <form class="add" data-form="add-card" autocomplete="off">
    <input name="term" placeholder="Mot" aria-label="Mot" required enterkeyhint="next">
    <input name="def" placeholder="Traduction" aria-label="Traduction" required enterkeyhint="done">
    <button class="btn primary" aria-label="Ajouter">${icon('plus')}</button>
  </form>
  <p class="hint">Plusieurs réponses possibles : sépare-les par « / ». <button class="link" data-action="import">Importer une liste</button></p>

  <div class="tabs" role="tablist">
    ${tab('all', 'Tous')}${tab('failing', 'Ratés')}${tab('learned', 'Réussis')}${tab('new', 'Nouveaux')}
  </div>
  ${deckTab === 'failing' && shown.length ? `<p class="hint">Un mot quitte les ratés quand tu le réussis du premier coup ${RECOVERY_SESSIONS} jours différents, sans le rater entre-temps.</p>` : ''}
  <ul class="words">
    ${
      shown.length
        ? shown
            .map(
              (w) => `<li>
          <button class="word ${w.failing ? 'is-fail' : ''}" data-action="edit-card" data-id="${w.id}">
            <span class="w-term">${esc(w.term)}</span>
            <span class="w-def">${esc(w.def)}</span>
            <span class="w-meta">
              ${
                !w.seen
                  ? '<span class="tag">nouveau</span>'
                  : `${levelDots(w)}${memory(w)}<span>${isDue(w) ? '<b>à réviser</b>' : when(w.due)}</span>${w.wrong ? `<span class="fail">✕ ${w.wrong}</span>` : ''}`
              }
            </span>
          </button>
        </li>`
            )
            .join('')
        : `<li class="empty">${
            { all: 'Pas encore de mots.', failing: 'Aucun mot raté. Bien joué.', learned: 'Aucun mot réussi pour l’instant.', new: 'Aucun nouveau mot.' }[deckTab]
          }</li>`
    }
  </ul>
  `;
  app.dataset.deck = deck.id;
}

// ——— session d'étude ———

let study = null;

function studyStart(id, kind) {
  const deck = store.deck(id);
  if (!deck) return (location.hash = '#/');
  const cards = pickCards(deck, kind, store.settings.sessionSize);
  if (!cards.length) return (location.hash = `#/deck/${id}`);
  study = {
    deck,
    kind,
    session: new Session(cards),
    byId: new Map(deck.cards.map((c) => [c.id, c])),
    revealed: false,
    feedback: null,
    dir: 'term',
    shownId: null,
  };
  document.title = `${deck.name} — session`;
  document.addEventListener('keydown', studyKeys);
  leaveStudy = () => {
    document.removeEventListener('keydown', studyKeys);
    study = null;
  };
  nextCard();
}

function nextCard() {
  const st = study;
  st.revealed = false;
  st.feedback = null;
  if (st.session.isOver) return renderSummary();
  const d = store.settings.direction;
  st.dir = d === 'mixed' ? (Math.random() < 0.5 ? 'term' : 'def') : d;
  st.shownId = st.session.current;
  renderStudy();
  if (store.settings.autoSpeak && st.dir === 'term') sayPrompt();
}

function promptAnswer() {
  const card = study.byId.get(study.shownId);
  const { deck } = study;
  return study.dir === 'term'
    ? { q: card.term, a: card.def, qLang: deck.langTerm, aLang: deck.langDef }
    : { q: card.def, a: card.term, qLang: deck.langDef, aLang: deck.langTerm };
}

function sayPrompt() {
  const p = promptAnswer();
  speak(p.q, p.qLang);
}

function renderStudy() {
  const st = study;
  const s = st.session;
  const card = st.byId.get(st.shownId);
  const p = promptAnswer();
  const state = s.state.get(card.id);
  const mode = store.settings.mode;
  const pct = (s.done / s.total) * 100;
  const fb = st.feedback;

  let back = '';
  if (mode === 'flip') {
    back = st.revealed
      ? `<div class="answer"><span lang="${p.aLang}">${esc(p.a)}</span>
          <button class="icon-btn soft" data-action="say" data-which="a" aria-label="Écouter">${icon('sound')}</button></div>
          ${card.note ? `<p class="note">${esc(card.note)}</p>` : ''}`
      : `<p class="tap">Touchez pour retourner</p>`;
  } else if (fb) {
    back = `<div class="answer ${fb.ok ? 'ok' : 'ko'}"><span lang="${p.aLang}">${esc(p.a)}</span>
        <button class="icon-btn soft" data-action="say" data-which="a" aria-label="Écouter">${icon('sound')}</button></div>
        ${!fb.ok && fb.given ? `<p class="given">Ta réponse : <s>${esc(fb.given)}</s></p>` : ''}
        ${fb.hint ? `<p class="hint-inline">${esc(fb.hint)}</p>` : ''}`;
  }

  const controls =
    mode === 'flip'
      ? st.revealed
        ? `<div class="grade">
            <button class="btn fail big" data-action="grade" data-ok="0"><span>Raté</span><kbd>1</kbd></button>
            <button class="btn ok big" data-action="grade" data-ok="1"><span>Je savais</span><kbd>2</kbd></button>
          </div>`
        : `<button class="btn big wide" data-action="reveal"><span>Retourner</span><kbd>espace</kbd></button>`
      : fb
        ? `<div class="grade">
            ${fb.ok || !fb.given ? '' : `<button class="btn ok big" data-action="override"><span>J’avais bon</span><kbd>J</kbd></button>`}
            <button class="btn primary big" data-action="continue" id="continue"><span>${fb.ok ? 'Continuer' : 'J’avais faux'}</span><kbd>entrée</kbd></button>
          </div>
          ${
            !fb.ok && fb.given
              ? `<p class="override-help">Faute de frappe ? « J’avais bon » compte ta réponse comme juste.
                 <button class="link" data-action="accept-variant">Accepter aussi « ${esc(fb.given.trim())} » pour ce mot</button></p>`
              : ''
          }`
        : `<form class="write" data-form="write" autocomplete="off">
            <input name="a" id="answer" lang="${p.aLang}" placeholder="${st.dir === 'term' ? 'Traduction' : 'Mot'}…" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go">
            <button class="btn primary">Valider</button>
          </form>
          <button class="link center" data-action="giveup">Je ne sais pas</button>`;

  app.innerHTML = `
  <div class="study">
    <header class="study-top">
      <a class="icon-btn" href="#/deck/${st.deck.id}" aria-label="Quitter">${icon('close')}</a>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${s.total}" aria-valuenow="${s.done}">
        <span style="width:${pct}%"></span>
      </div>
      <span class="count">${s.done}<span>/${s.total}</span></span>
    </header>
    <p class="study-sub">
      <span>${st.kind === 'failing' ? 'Ratés' : st.kind === 'all' ? 'Tout le paquet' : 'Apprendre'}</span>
      ${s.pendingMissed ? `<span class="fail">↻ ${plural(s.pendingMissed, 'mot revient', 'mots reviennent')}</span>` : ''}
    </p>
    ${
      st.undo
        ? `<button class="undo" data-action="undo">${icon('undo')} Corriger ma réponse à « ${esc(st.byId.get(st.undo.id)[st.undo.dir === 'term' ? 'term' : 'def'])} »${st.undo.ok ? '' : ' (comptée fausse)'}</button>`
        : ''
    }

    <article class="card ${st.dealt === card.id + st.session.answers ? '' : 'deal'} ${mode === 'flip' && !st.revealed ? 'clickable' : ''} ${fb ? (fb.ok ? 'is-ok' : 'is-ko') : ''}" ${mode === 'flip' && !st.revealed ? 'data-action="reveal"' : ''}>
      <div class="card-head">
        ${state.misses ? `<span class="tag fail">Revient · encore ${state.need}</span>` : card.failing ? '<span class="tag fail">Dans tes ratés</span>' : !card.seen ? '<span class="tag">Nouveau</span>' : '<span class="tag">Révision</span>'}
        <button class="icon-btn soft" data-action="say" data-which="q" aria-label="Écouter">${icon('sound')}</button>
      </div>
      <div class="question" lang="${p.qLang}">${esc(p.q)}</div>
      <div class="back">${back}</div>
    </article>

    <div class="controls">${controls}</div>
  </div>`;

  st.dealt = card.id + s.answers;
  if (mode === 'write' && !fb) {
    const input = document.getElementById('answer');
    input && input.focus({ preventScroll: true });
  } else if (fb) document.getElementById('continue')?.focus({ preventScroll: true });
}

// hard : juste mais avec une hésitation (accent, article oublié) → FSRS espace un peu moins.
function grade(ok, hard = false) {
  const st = study;
  const retention = store.settings.retention;
  snapshot(ok);
  const res = st.session.answer(ok);
  const card = st.byId.get(res.id);
  if (ok) card.right++;
  else card.wrong++;
  store.logAnswer(ok);
  if (res.finished && res.firstTry) applyResult(card, hard ? Rating.Hard : Rating.Good, Date.now(), retention);
  else if (!ok && st.session.state.get(res.id).misses === 1) {
    // Raté : il entre tout de suite dans la liste des ratés (même si on quitte la session).
    applyResult(card, Rating.Again, Date.now(), retention);
  }
  save();
  nextCard();
}

// ——— corriger la dernière réponse ———
// Avant chaque réponse, on garde une copie de l'état pour pouvoir revenir en arrière.

function snapshot(ok) {
  const st = study;
  const s = st.session;
  const id = st.shownId;
  st.undo = {
    ok,
    id,
    dir: st.dir,
    feedback: st.feedback,
    card: structuredClone(st.byId.get(id)),
    session: {
      queue: [...s.queue],
      state: new Map([...s.state].map(([k, v]) => [k, { ...v }])),
      passed: [...s.passed],
      missed: [...s.missed],
      finished: [...s.finished],
      answers: s.answers,
    },
  };
}

function undo() {
  const st = study;
  const u = st?.undo;
  if (!u) return;
  const card = st.byId.get(u.id);
  for (const k of Object.keys(card)) delete card[k];
  Object.assign(card, u.card);
  Object.assign(st.session, u.session);
  store.unlogAnswer(u.ok);
  save();
  st.undo = null;
  st.summary = false;
  st.shownId = u.id;
  st.dir = u.dir;
  st.revealed = true;
  // En mode écrit, on revient sur l'écran de correction de ce mot.
  st.feedback = u.feedback && { ...u.feedback };
  renderStudy();
  toast('Réponse annulée : choisis à nouveau');
}

function submitWrite(given) {
  const p = promptAnswer();
  const r = checkAnswer(given, p.a);
  if (r.verdict === 'right') {
    study.feedback = { ok: true, given, hint: r.hint };
  } else {
    study.feedback = {
      ok: false,
      given,
      hint: r.verdict === 'close' ? 'Presque ! Une seule petite différence.' : '',
    };
  }
  renderStudy();
  if (study.feedback.ok) {
    const fb = study.feedback;
    setTimeout(() => {
      if (study && study.feedback === fb) grade(true, !!fb.hint);
    }, r.hint ? 1600 : 700);
  }
}

// « J'avais bon » : faute de frappe, la réponse compte comme juste.
function overrideRight() {
  study.feedback.ok = true;
  grade(true);
}

// Ajoute la réponse tapée aux réponses acceptées du mot (synonyme), puis compte juste.
function acceptVariant() {
  const card = study.byId.get(study.shownId);
  const field = study.dir === 'term' ? 'def' : 'term';
  const given = study.feedback.given.trim();
  if (given) card[field] = `${card[field]} / ${given}`;
  toast(`« ${given} » sera acceptée la prochaine fois`);
  overrideRight();
}

function studyKeys(e) {
  if (!study) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && e.target.tagName !== 'INPUT') {
    e.preventDefault();
    return undo();
  }
  if (study.summary) return;
  const mode = store.settings.mode;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  // Entrée et espace sur un bouton : on laisse le bouton faire son travail.
  if (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;
  if (mode === 'write' && study.feedback && !study.feedback.ok && study.feedback.given && e.key.toLowerCase() === 'j') {
    e.preventDefault();
    return overrideRight();
  }
  if (mode === 'flip') {
    if (!study.revealed && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      reveal();
    } else if (study.revealed && (e.key === '1' || e.key === 'ArrowLeft')) grade(false);
    else if (study.revealed && (e.key === '2' || e.key === 'ArrowRight')) grade(true);
  } else if (study.feedback && e.key === 'Enter') {
    e.preventDefault();
    grade(study.feedback.ok, !!study.feedback.hint);
  }
}

function reveal() {
  study.revealed = true;
  renderStudy();
  if (store.settings.autoSpeak && study.dir === 'def') {
    const p = promptAnswer();
    speak(p.a, p.aLang);
  }
}

function renderSummary() {
  const st = study;
  st.summary = true;
  const s = st.session;
  const passed = s.passed.map((id) => st.byId.get(id));
  const missed = s.missed.map((id) => st.byId.get(id));
  const score = Math.round((passed.length / s.total) * 100);
  const item = (c) => `<li><span>${esc(c.term)}</span><span>${esc(c.def)}</span></li>`;
  const failingLeft = st.deck.cards.filter((c) => c.failing).length;

  app.innerHTML = `
  <div class="summary">
    <header class="top">
      <a class="icon-btn" href="#/deck/${st.deck.id}" aria-label="Retour">${icon('close')}</a>
    </header>
    <p class="eyebrow">Session terminée</p>
    ${st.undo ? `<button class="undo" data-action="undo">${icon('undo')} Corriger ma dernière réponse</button>` : ''}
    <h1 class="title big">${score}<span>%</span> du premier coup</h1>
    <p class="lede">${plural(s.total, 'mot', 'mots')}, ${plural(s.answers, 'réponse', 'réponses')}. Les mots réussis reviendront plus tard, de plus en plus espacés ; les ratés reviennent dès demain.</p>

    <div class="split">
      <section>
        <h2 class="ok">Réussis <span>${passed.length}</span></h2>
        <ul class="mini">${passed.map(item).join('') || '<li class="empty">—</li>'}</ul>
      </section>
      <section>
        <h2 class="fail">Ratés <span>${missed.length}</span></h2>
        <ul class="mini fail">${missed.map(item).join('') || '<li class="empty">Aucun !</li>'}</ul>
      </section>
    </div>

    <div class="row">
      ${failingLeft ? `<a class="btn fail big" href="#/study/${st.deck.id}/failing" data-action="restart">Revoir les ratés <b>${failingLeft}</b></a>` : ''}
      <a class="btn big" href="#/deck/${st.deck.id}">Retour au paquet</a>
    </div>
  </div>`;
}

// ——— réglages ———

function settingsView() {
  document.title = 'Réglages — Carnet';
  const s = store.settings;
  app.innerHTML = `
  <header class="top">
    <a class="icon-btn" href="#/" aria-label="Retour">${icon('back')}</a>
  </header>
  <h1 class="title">Réglages</h1>

  <form class="settings" data-form="settings">
    <label class="field">
      <span>Mots par session</span>
      <input type="number" name="sessionSize" min="5" max="200" step="5" value="${s.sessionSize}">
    </label>
    <label class="field">
      <span>Rétention visée</span>
      <select name="retention">
        ${[
          [0.8, '80 % — moins de révisions'],
          [0.85, '85 %'],
          [0.9, '90 % — recommandé'],
          [0.95, '95 % — beaucoup plus de révisions'],
        ]
          .map(([v, l]) => `<option value="${v}" ${v === s.retention ? 'selected' : ''}>${l}</option>`)
          .join('')}
      </select>
    </label>
    <label class="field check">
      <input type="checkbox" name="autoSpeak" ${s.autoSpeak ? 'checked' : ''}>
      <span>Prononcer automatiquement les mots</span>
    </label>
  </form>

  <h2 class="h2">Comment ça marche</h2>
  <ol class="explain">
    <li><b>Pendant une session</b>, un mot réussi du premier coup est terminé. Un mot raté revient trois cartes plus loin, puis encore plus loin : il faut le réussir deux fois pour qu’il sorte.</li>
    <li><b>Les ratés</b> vont dans leur propre liste, que tu peux réviser à part. Ils en sortent quand tu les réussis du premier coup ${RECOVERY_SESSIONS} jours différents, sans le rater entre-temps.</li>
    <li><b>Sur le long terme</b>, l’algorithme FSRS calcule pour chaque mot la probabilité que tu t’en souviennes, à partir de tout ton historique avec ce mot. Il le refait passer juste avant que cette probabilité descende sous ta rétention visée. Un mot facile s’espace vite (3 jours, 2 semaines, 2 mois…), un mot difficile revient plus souvent. Un raté revient dès le lendemain.</li>
    <li><b>Le pourcentage</b> affiché à côté d’un mot est sa mémoire estimée aujourd’hui. Les points montrent la solidité du souvenir ; à partir de 3 semaines de stabilité, le mot est acquis.</li>
  </ol>

  <h2 class="h2">Importer depuis Quizlet</h2>
  <ol class="explain">
    <li>Glisse ce bouton dans ta barre de favoris (sur téléphone : copie le lien et crée un favori avec) : <a class="btn small" href="${esc(quizletBookmarklet())}" onclick="event.preventDefault()">→ Carnet</a> <button class="link" data-action="copy-bookmarklet">copier le lien</button></li>
    <li><a href="https://quizlet.com" target="_blank" rel="noopener">Ouvre Quizlet</a> et va sur la page d’un set.</li>
    <li>Clique sur le favori « → Carnet » : le set s’ouvre ici, prêt à être importé.</li>
  </ol>

  <h2 class="h2">Sauvegarde</h2>
  <p class="hint">Tes mots sont enregistrés sur cet appareil uniquement. Exporte une sauvegarde pour les transférer.</p>
  <div class="row">
    <button class="btn" data-action="export">${icon('download')} Exporter</button>
    <label class="btn">${icon('upload')} Importer<input type="file" accept="application/json,.json" data-action="import-file" hidden></label>
  </div>
  `;
}

// ——— dialogues ———

function dialog(html, onSubmit) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form method="dialog" class="dlg">${html}</form>`;
  document.body.append(d);
  d.addEventListener('close', () => {
    if (d.returnValue && d.returnValue !== 'cancel') onSubmit(d.returnValue, new FormData(d.querySelector('form')), d);
    d.remove();
  });
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close('cancel');
  });
  d.showModal();
  d.querySelector('[autofocus]')?.focus();
  return d;
}

function newDeckDialog() {
  dialog(
    `<h2>Nouveau paquet</h2>
    <label class="field"><span>Nom</span><input name="name" required autofocus placeholder="Espagnol — chapitre 3"></label>
    <div class="row">
      <label class="field"><span>Langue des mots</span><select name="langTerm">${langOptions('en-GB')}</select></label>
      <label class="field"><span>Langue des traductions</span><select name="langDef">${langOptions('fr-FR')}</select></label>
    </div>
    <menu><button class="btn" value="cancel" formnovalidate>Annuler</button><button class="btn primary" value="ok">Créer</button></menu>`,
    (_, f) => {
      const deck = store.addDeck(f.get('name').trim() || 'Sans nom', f.get('langTerm'), f.get('langDef'));
      location.hash = `#/deck/${deck.id}`;
    }
  );
}

function editDeckDialog(deck) {
  dialog(
    `<h2>Modifier le paquet</h2>
    <label class="field"><span>Nom</span><input name="name" required value="${esc(deck.name)}"></label>
    <div class="row">
      <label class="field"><span>Langue des mots</span><select name="langTerm">${langOptions(deck.langTerm)}</select></label>
      <label class="field"><span>Langue des traductions</span><select name="langDef">${langOptions(deck.langDef)}</select></label>
    </div>
    <div class="row">
      <button class="btn small" value="swap" formnovalidate>Inverser mots et traductions</button>
      <button class="btn small" value="reset" formnovalidate>Remettre à zéro</button>
    </div>
    <menu>
      <button class="btn danger-text" value="delete" formnovalidate>Supprimer</button>
      <span class="spacer"></span>
      <button class="btn" value="cancel" formnovalidate>Annuler</button><button class="btn primary" value="ok">Enregistrer</button>
    </menu>`,
    (v, f) => {
      if (v === 'delete') {
        if (confirm(`Supprimer « ${deck.name} » et ses ${deck.cards.length} mots ?`)) {
          store.removeDeck(deck.id);
          location.hash = '#/';
        }
        return;
      }
      if (v === 'swap') {
        deck.cards.forEach((c) => ([c.term, c.def] = [c.def, c.term]));
        [deck.langTerm, deck.langDef] = [deck.langDef, deck.langTerm];
      } else if (v === 'reset') {
        if (!confirm('Effacer toute la progression de ce paquet ?')) return;
        deck.cards = deck.cards.map((c) => ({ ...newCard(c.term, c.def, c), id: c.id, createdAt: c.createdAt }));
      } else {
        deck.name = f.get('name').trim() || deck.name;
        deck.langTerm = f.get('langTerm');
        deck.langDef = f.get('langDef');
      }
      save();
      route();
    }
  );
}

function editCardDialog(deck, card) {
  dialog(
    `<h2>Modifier le mot</h2>
    <label class="field"><span>Mot</span><input name="term" required value="${esc(card.term)}" autofocus></label>
    <label class="field"><span>Traduction</span><input name="def" required value="${esc(card.def)}"></label>
    <label class="field"><span>Note (exemple, contexte…)</span><textarea name="note" rows="2">${esc(card.note)}</textarea></label>
    <p class="hint">${
      card.seen
        ? `Vu ${plural(card.seen, 'fois', 'fois')} · ${card.right} juste · ${card.wrong} faux<br>${
            card.fsrs
              ? `Mémoire estimée aujourd’hui ${pct(recall(card, Date.now(), store.settings.retention))} · stable environ ${days(stability(card))} · difficulté ${card.fsrs.difficulty.toFixed(1).replace('.', ',')}/10<br>`
              : ''
          }Prochaine révision ${when(card.due)}`
        : 'Jamais étudié'
    }</p>
    <menu>
      <button class="btn danger-text" value="delete" formnovalidate>Supprimer</button>
      <span class="spacer"></span>
      ${card.failing ? '<button class="btn small" value="unfail" formnovalidate>Retirer des ratés</button>' : ''}
      <button class="btn" value="cancel" formnovalidate>Annuler</button><button class="btn primary" value="ok">Enregistrer</button>
    </menu>`,
    (v, f) => {
      if (v === 'delete') deck.cards = deck.cards.filter((c) => c.id !== card.id);
      else if (v === 'unfail') card.failing = false;
      else {
        card.term = f.get('term').trim() || card.term;
        card.def = f.get('def').trim() || card.def;
        card.note = f.get('note').trim();
      }
      save();
      route();
    }
  );
}

function importDialog(deck) {
  const d = dialog(
    `<h2>Importer une liste</h2>
    <p class="hint">Une ligne par mot. Sépare le mot et sa traduction par une tabulation (export Quizlet), « - », « ; » ou « , ».</p>
    <textarea name="text" rows="9" placeholder="to achieve - accomplir&#10;although - bien que" autofocus></textarea>
    <p class="hint" id="preview">0 mot détecté</p>
    <menu><button class="btn" value="cancel" formnovalidate>Annuler</button><button class="btn primary" value="ok">Importer</button></menu>`,
    (_, f) => {
      const pairs = parseImport(f.get('text'));
      const existing = new Set(deck.cards.map((c) => c.term.toLowerCase()));
      const fresh = pairs.filter((p) => !existing.has(p.term.toLowerCase()));
      deck.cards.push(...fresh.map((p) => newCard(p.term, p.def)));
      save();
      route();
      toast(`${plural(fresh.length, 'mot ajouté', 'mots ajoutés')}${pairs.length > fresh.length ? ` (${pairs.length - fresh.length} déjà présents)` : ''}`);
    }
  );
  const ta = d.querySelector('textarea');
  ta.addEventListener('input', () => {
    const n = parseImport(ta.value).length;
    d.querySelector('#preview').textContent = `${plural(n, 'mot détecté', 'mots détectés')}`;
  });
}

// ——— import Quizlet (favori) ———

// Code exécuté sur la page Quizlet : lit les mots, puis ouvre Carnet avec les données dans le # (jamais envoyées à un serveur).
function quizletBookmarklet() {
  const target = location.origin + location.pathname + '#/quizlet/';
  const code = `(()=>{const P=[],seen=new Set,add=(a,b)=>{a=(a||'').trim();b=(b||'').trim();const k=a+'\\u0000'+b;if(a&&b&&!seen.has(k)){seen.add(k);P.push([a,b])}};
document.querySelectorAll('.SetPageTerms-term,[data-testid="set-page-term-card"],[aria-label="Term"]').forEach(e=>{const t=e.querySelectorAll('.TermText,[data-testid="set-page-card-side"]');if(t.length>=2)add(t[0].innerText,t[1].innerText)});
if(!P.length){const w=o=>{if(!o||typeof o!=='object')return;if(typeof o.word==='string'&&typeof o.definition==='string')add(o.word,o.definition);if(Array.isArray(o.cardSides)&&o.cardSides.length>=2){const g=s=>(s.media||[]).map(m=>m.plainText||'').join(' ');add(g(o.cardSides[0]),g(o.cardSides[1]))}for(const k in o)w(o[k])};try{w(JSON.parse(document.getElementById('__NEXT_DATA__').textContent))}catch(e){}}
if(!P.length){alert('Carnet : aucun mot trouvé. Ouvre la page d’un set Quizlet (pas la page d’accueil) et fais défiler jusqu’en bas.');return}
const j=JSON.stringify({t:(document.querySelector('h1')||{}).innerText||document.title,c:P});const b=btoa(unescape(encodeURIComponent(j))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
location.href=${JSON.stringify(target)}+b})()`;
  return 'javascript:' + encodeURIComponent(code.replace(/\n/g, ''));
}

function quizletImport(payload) {
  let data;
  try {
    const b = payload.replace(/-/g, '+').replace(/_/g, '/');
    data = JSON.parse(decodeURIComponent(escape(atob(b))));
  } catch {
    toast('Lien d’import invalide');
    return (location.hash = '#/');
  }
  const pairs = (data.c || []).filter((p) => Array.isArray(p) && p[0] && p[1]).map(([term, def]) => ({ term: String(term), def: String(def) }));
  const title = String(data.t || 'Quizlet').replace(/\s*\|\s*Quizlet.*$/i, '').replace(/^Flashcards\s*/i, '').trim() || 'Quizlet';
  history.replaceState(null, '', '#/');
  home();
  const decks = store.decks || [];
  dialog(
    `<h2>Importer de Quizlet</h2>
    <p class="hint">${plural(pairs.length, 'mot trouvé', 'mots trouvés')}${pairs.length ? ` : ${esc(pairs.slice(0, 3).map((p) => p.term).join(', '))}${pairs.length > 3 ? '…' : ''}` : ''}</p>
    <label class="field"><span>Mettre dans</span><select name="target">
      <option value="">Nouveau paquet</option>
      ${decks.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}
    </select></label>
    <label class="field"><span>Nom du nouveau paquet</span><input name="name" value="${esc(title)}"></label>
    <div class="row">
      <label class="field"><span>Langue des mots</span><select name="langTerm">${langOptions('en-GB')}</select></label>
      <label class="field"><span>Langue des traductions</span><select name="langDef">${langOptions('fr-FR')}</select></label>
    </div>
    <menu><button class="btn" value="cancel" formnovalidate>Annuler</button><button class="btn primary" value="ok" ${pairs.length ? '' : 'disabled'}>Importer</button></menu>`,
    (_, f) => {
      const deck = store.deck(f.get('target')) || store.addDeck(f.get('name').trim() || title, f.get('langTerm'), f.get('langDef'));
      const existing = new Set(deck.cards.map((c) => c.term.toLowerCase()));
      const fresh = pairs.filter((p) => !existing.has(p.term.toLowerCase()));
      deck.cards.push(...fresh.map((p) => newCard(p.term, p.def)));
      save();
      location.hash = `#/deck/${deck.id}`;
      toast(`${plural(fresh.length, 'mot ajouté', 'mots ajoutés')}${pairs.length > fresh.length ? ` (${pairs.length - fresh.length} déjà présents)` : ''}`);
    }
  );
}

// ——— événements ———

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  const deck = store.deck(app.dataset.deck);
  switch (a) {
    case 'new-deck':
      return newDeckDialog();
    case 'copy-bookmarklet':
      return navigator.clipboard.writeText(quizletBookmarklet()).then(() => toast('Lien copié : colle-le comme adresse d’un nouveau favori'));
    case 'edit-deck':
      return deck && editDeckDialog(deck);
    case 'edit-card':
      return deck && editCardDialog(deck, deck.cards.find((c) => c.id === el.dataset.id));
    case 'import':
      return deck && importDialog(deck);
    case 'tab':
      deckTab = el.dataset.tab;
      return route();
    case 'pref':
      store.setSettings({ [el.dataset.k]: el.dataset.v });
      return route();
    case 'reveal':
      return study && !study.revealed && reveal();
    case 'grade':
      return study && grade(el.dataset.ok === '1');
    case 'continue':
      return study && grade(study.feedback.ok, !!study.feedback.hint);
    case 'override':
      return study && overrideRight();
    case 'accept-variant':
      return study && acceptVariant();
    case 'undo':
      return study && undo();
    case 'giveup':
      return study && submitWrite('');
    case 'say': {
      e.stopPropagation();
      const p = promptAnswer();
      return el.dataset.which === 'q' ? speak(p.q, p.qLang) : speak(p.a, p.aLang);
    }
    case 'restart':
      // même URL possible : on force le rechargement de la session
      if (location.hash === el.getAttribute('href')) {
        e.preventDefault();
        route();
      }
      return;
    case 'export': {
      const blob = new Blob([store.exportJSON()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = Object.assign(document.createElement('a'), { href: url, download: `carnet-${new Date().toISOString().slice(0, 10)}.json` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.action === 'import-file' && el.files[0]) {
    if (!confirm('Remplacer toutes tes données par cette sauvegarde ?')) return;
    try {
      store.importJSON(await el.files[0].text());
      toast('Sauvegarde importée');
      location.hash = '#/';
    } catch {
      toast('Fichier invalide');
    }
  }
  const form = el.closest('[data-form="settings"]');
  if (form) {
    const n = parseInt(form.sessionSize.value, 10);
    store.setSettings({
      sessionSize: Math.min(Math.max(isNaN(n) ? 20 : n, 5), 200),
      autoSpeak: form.autoSpeak.checked,
      retention: parseFloat(form.retention.value) || 0.9,
    });
    toast('Enregistré');
  }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const deck = store.deck(app.dataset.deck);
  if (form.dataset.form === 'add-card' && deck) {
    const term = form.term.value.trim();
    const def = form.def.value.trim();
    if (!term || !def) return;
    if (deck.cards.some((c) => c.term.toLowerCase() === term.toLowerCase())) {
      toast('Ce mot est déjà dans le paquet');
      return;
    }
    deck.cards.push(newCard(term, def));
    save();
    deckTab = 'all';
    route();
    document.querySelector('[data-form="add-card"] input[name="term"]').focus();
  } else if (form.dataset.form === 'write' && study) {
    submitWrite(form.a.value);
  }
});

route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
