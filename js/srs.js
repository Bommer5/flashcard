// Moteur d'apprentissage.
// Long terme : algorithme FSRS (bibliothèque ts-fsrs). Pour chaque mot, il estime la probabilité
// que tu t'en souviennes et le refait passer juste avant qu'elle descende sous la rétention visée (90 %).
// Court terme : la file de session fait revenir les mots ratés plusieurs fois.
import { fsrs, createEmptyCard, Rating, State } from './vendor/ts-fsrs.mjs';

export { Rating };

const DAY = 24 * 60 * 60 * 1000;

export const MASTERED_DAYS = 21; // mot acquis : stabilité de 3 semaines ou plus
// Seuils de stabilité (en jours) pour les petits points de niveau.
const LEVELS = [1, 3, 7, 14, 30, 60, 120, 240];
export const MAX_LEVEL = LEVELS.length;
// Anciennes boîtes de Leitner (versions précédentes), pour migrer les mots déjà étudiés.
const LEGACY_INTERVALS = [0, 1, 2, 4, 7, 15, 30, 60, 120];

// Combien de bonnes réponses il faut, dans la même session, pour qu'un mot raté sorte de la file.
export const RECOVERY_IN_SESSION = 2;
// Combien de sessions réussies du premier coup pour sortir de la liste des ratés.
export const RECOVERY_SESSIONS = 2;

let scheduler = null;
let schedulerRetention = null;
export function getScheduler(retention = 0.9) {
  if (!scheduler || schedulerRetention !== retention) {
    scheduler = fsrs({
      request_retention: retention,
      maximum_interval: 365,
      enable_fuzz: true, // étale un peu les dates pour éviter que tout revienne le même jour
      enable_short_term: false, // les répétitions du jour sont gérées par la file de session
    });
    schedulerRetention = retention;
  }
  return scheduler;
}

export function startOfDay(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function newCard(term, def, extra = {}) {
  return {
    id: uid(),
    term,
    def,
    note: extra.note || '',
    due: 0,
    fsrs: null, // état FSRS (stabilité, difficulté...), créé au premier passage
    failing: false, // dans la liste des ratés
    recover: 0, // jours différents réussis du premier coup depuis le dernier raté
    recoverDay: 0, // jour de la dernière réussite comptée
    seen: 0,
    right: 0,
    wrong: 0,
    lapses: 0,
    lastSeen: 0,
    createdAt: Date.now(),
  };
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function status(card) {
  if (card.failing) return 'failing';
  if (!card.seen) return 'new';
  return 'learned';
}

export function isDue(card, now = Date.now()) {
  return card.seen > 0 && card.due <= now;
}

// Convertit l'état stocké (nombres) en carte ts-fsrs (dates).
function toFsrs(card, now) {
  const f = card.fsrs;
  if (f) {
    return { ...f, due: new Date(f.due), last_review: f.last_review ? new Date(f.last_review) : undefined };
  }
  if (card.seen) {
    // Mot étudié avec l'ancien système de boîtes : on part de son intervalle actuel.
    const box = Math.min(card.box || 1, LEGACY_INTERVALS.length - 1);
    const days = Math.max(LEGACY_INTERVALS[box], 1);
    return {
      due: new Date(card.due || now),
      stability: days,
      difficulty: card.failing ? 7 : 5,
      elapsed_days: 0,
      scheduled_days: days,
      reps: card.seen,
      lapses: card.lapses || 0,
      learning_steps: 0,
      state: State.Review,
      last_review: new Date(card.lastSeen || now),
    };
  }
  return createEmptyCard(new Date(now));
}

export function stability(card) {
  return card.fsrs ? card.fsrs.stability : 0;
}

export function level(card) {
  const s = stability(card);
  return LEVELS.filter((t) => s >= t).length;
}

export function isMastered(card) {
  return !card.failing && stability(card) >= MASTERED_DAYS;
}

// Probabilité estimée de se souvenir du mot maintenant (0 à 1), ou null si jamais étudié.
export function recall(card, now = Date.now(), retention = 0.9) {
  if (!card.fsrs) return null;
  return getScheduler(retention).get_retrievability(toFsrs(card, now), new Date(now), false);
}

export function deckCounts(deck, now = Date.now()) {
  const c = { total: 0, new: 0, failing: 0, learned: 0, mastered: 0, due: 0 };
  for (const card of deck.cards) {
    c.total++;
    c[status(card)]++;
    if (isMastered(card)) c.mastered++;
    if (isDue(card, now)) c.due++;
  }
  return c;
}

// Enregistre une réponse dans FSRS.
// rating : Rating.Again (raté), Rating.Hard (juste mais hésitant), Rating.Good (juste).
export function applyResult(card, rating, now = Date.now(), retention = 0.9) {
  const next = getScheduler(retention).next(toFsrs(card, now), new Date(now), rating).card;
  const today = startOfDay(now);
  // Dates arrondies au jour : un mot prévu « demain » est disponible dès minuit.
  let due = startOfDay(next.due.getTime());
  if (rating === Rating.Again) {
    // Un raté revient dès demain, quoi que dise FSRS.
    due = today + DAY;
    card.lapses += card.seen ? 1 : 0;
    card.failing = true;
    card.recover = 0;
    card.recoverDay = 0;
  } else {
    due = Math.max(due, today + DAY);
    // Une seule réussite comptée par jour : il faut s'en souvenir sur plusieurs jours.
    if (card.failing && card.recoverDay !== today) {
      card.recoverDay = today;
      if (++card.recover >= RECOVERY_SESSIONS) {
        card.failing = false;
        card.recover = 0;
      }
    }
  }
  card.fsrs = {
    ...next,
    due,
    last_review: now,
  };
  delete card.box;
  card.due = due;
  card.lastSeen = now;
  card.seen++;
}

// Choisit les mots d'une session.
// kind : 'learn' (à réviser + nouveaux), 'failing' (ratés), 'all' (tout le paquet)
export function pickCards(deck, kind, size, now = Date.now()) {
  const cards = deck.cards;
  if (kind === 'failing') return shuffle(cards.filter((c) => c.failing));
  if (kind === 'all') return shuffle([...cards]);
  const due = cards
    .filter((c) => isDue(c, now))
    .sort((a, b) => Number(b.failing) - Number(a.failing) || a.due - b.due);
  const fresh = cards.filter((c) => !c.seen);
  // Les révisions passent d'abord, les nouveaux mots complètent la session.
  const picked = due.slice(0, size);
  return shuffle([...picked, ...fresh.slice(0, size - picked.length)]);
}

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// File d'une session. Un mot réussi du premier coup sort. Un mot raté revient
// 3 cartes plus loin, puis encore plus loin, jusqu'à 2 bonnes réponses.
export class Session {
  constructor(cards) {
    this.queue = cards.map((c) => c.id);
    this.state = new Map(
      cards.map((c) => [c.id, { misses: 0, need: 0, shown: 0 }])
    );
    this.passed = []; // réussis du premier coup
    this.missed = []; // ratés au moins une fois (dans l'ordre)
    this.finished = []; // tous les mots sortis de la file
    this.answers = 0;
  }

  get total() {
    return this.state.size;
  }
  get done() {
    return this.finished.length;
  }
  get current() {
    return this.queue[0];
  }
  get isOver() {
    return this.queue.length === 0;
  }
  get pendingMissed() {
    return this.queue.filter((id) => this.state.get(id).misses > 0).length;
  }

  // Renvoie { id, finished, firstTry } quand un mot sort de la file, sinon { id, finished:false }.
  answer(correct) {
    const id = this.queue.shift();
    const st = this.state.get(id);
    st.shown++;
    this.answers++;
    if (correct) {
      if (st.misses === 0) {
        this.passed.push(id);
        this.finished.push(id);
        return { id, finished: true, firstTry: true };
      }
      st.need--;
      if (st.need <= 0) {
        this.finished.push(id);
        return { id, finished: true, firstTry: false };
      }
      this.insert(id, 6); // une confirmation plus tard
      return { id, finished: false };
    }
    if (st.misses === 0) this.missed.push(id);
    st.misses++;
    st.need = RECOVERY_IN_SESSION;
    this.insert(id, 3);
    return { id, finished: false };
  }

  insert(id, gap) {
    // Évite de remontrer la même carte tout de suite quand il en reste d'autres.
    const pos = this.queue.length === 0 ? 0 : Math.min(gap, this.queue.length);
    this.queue.splice(pos, 0, id);
  }
}

// ——— Vérification des réponses tapées ———

export function normalize(s, { keepAccents = false } = {}) {
  let out = String(s).toLowerCase().trim();
  if (!keepAccents) out = out.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return out
    .replace(/[’']/g, "'")
    .replace(/\([^)]*\)/g, ' ') // le texte entre parenthèses est facultatif
    .replace(/[.,!?¿¡;:"«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Plusieurs réponses acceptées si séparées par / ; ou ,
export function variants(answer) {
  const parts = String(answer)
    .split(/[\/;,]/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length ? [answer, ...parts] : [answer];
}

const ARTICLE = /^(to|the|a|an|le|la|les|l'|un|une|des|der|die|das|el|los|las|il|lo|gli)\s*/;

export function checkAnswer(given, expected) {
  if (!normalize(given)) return { verdict: 'wrong' };
  for (const v of variants(expected)) {
    if (normalize(given, { keepAccents: true }) === normalize(v, { keepAccents: true }))
      return { verdict: 'right' };
  }
  for (const v of variants(expected)) {
    const a = normalize(given);
    const b = normalize(v);
    if (a === b) return { verdict: 'right', hint: 'Attention aux accents' };
    if (a.replace(ARTICLE, '') === b.replace(ARTICLE, '') && a.replace(ARTICLE, ''))
      return { verdict: 'right', hint: 'Attention à l’article' };
  }
  for (const v of variants(expected)) {
    const a = normalize(given);
    const b = normalize(v);
    if (b.length >= 5 && levenshtein(a, b) <= (b.length >= 10 ? 2 : 1))
      return { verdict: 'close' };
  }
  return { verdict: 'wrong' };
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// ——— Import texte (copier-coller depuis Quizlet, Excel, Anki...) ———

export function parseImport(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const seps = ['\t', ' - ', ' – ', ' — ', ' = ', ';', ' : ', ','];
  const sep = seps.find((s) => lines.length && lines.filter((l) => l.includes(s)).length >= lines.length * 0.8);
  if (!sep) return [];
  return lines
    .map((l) => {
      const i = l.indexOf(sep);
      if (i < 0) return null;
      return { term: l.slice(0, i).trim(), def: l.slice(i + sep.length).trim() };
    })
    .filter((p) => p && p.term && p.def);
}
