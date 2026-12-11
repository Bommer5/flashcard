// Sauvegarde locale (localStorage). Tout reste sur l'appareil.
import { newCard, uid, startOfDay } from './srs.js';

const KEY = 'carnet.v1';

const DEFAULT_SETTINGS = {
  sessionSize: 20,
  mode: 'flip', // 'flip' | 'write'
  direction: 'term', // 'term' (mot → traduction) | 'def' | 'mixed'
  autoSpeak: false,
  retention: 0.9, // probabilité de souvenir visée par FSRS
};

let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
      d.history = d.history || {};
      d.decks = d.decks || [];
      return d;
    }
  } catch (e) {
    console.error('Lecture impossible', e);
  }
  return seed();
}

function seed() {
  const deck = {
    id: uid(),
    name: 'Anglais — exemple',
    langTerm: 'en-GB',
    langDef: 'fr-FR',
    createdAt: Date.now(),
    cards: [
      ['to achieve', 'accomplir, atteindre'],
      ['to borrow', 'emprunter'],
      ['to lend', 'prêter'],
      ['a drawback', 'un inconvénient'],
      ['although', 'bien que'],
      ['to bring up', 'élever (un enfant) / aborder (un sujet)'],
      ['eventually', 'finalement'],
      ['actually', 'en fait'],
      ['to look forward to', 'avoir hâte de'],
      ['a shortcut', 'un raccourci'],
      ['to overcome', 'surmonter'],
      ['reliable', 'fiable'],
    ].map(([t, d]) => newCard(t, d)),
  };
  return { decks: [deck], settings: { ...DEFAULT_SETTINGS }, history: {} };
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    alert('Impossible de sauvegarder : stockage plein ?');
  }
}

export const store = {
  get decks() {
    return data.decks;
  },
  get settings() {
    return data.settings;
  },
  get history() {
    return data.history;
  },
  deck(id) {
    return data.decks.find((d) => d.id === id);
  },
  addDeck(name, langTerm = 'en-GB', langDef = 'fr-FR') {
    const deck = { id: uid(), name, langTerm, langDef, createdAt: Date.now(), cards: [] };
    data.decks.unshift(deck);
    save();
    return deck;
  },
  removeDeck(id) {
    data.decks = data.decks.filter((d) => d.id !== id);
    save();
  },
  logAnswer(correct) {
    const k = dayKey();
    const h = (data.history[k] ||= { n: 0, ok: 0 });
    h.n++;
    if (correct) h.ok++;
  },
  unlogAnswer(correct) {
    const h = data.history[dayKey()];
    if (!h) return;
    h.n = Math.max(h.n - 1, 0);
    if (correct) h.ok = Math.max(h.ok - 1, 0);
    if (!h.n) delete data.history[dayKey()];
  },
  setSettings(patch) {
    Object.assign(data.settings, patch);
    save();
  },
  exportJSON() {
    return JSON.stringify(data, null, 2);
  },
  importJSON(text) {
    const d = JSON.parse(text);
    if (!Array.isArray(d.decks)) throw new Error('Fichier invalide');
    d.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
    d.history = d.history || {};
    data = d;
    save();
  },
  streak() {
    let n = 0;
    let t = startOfDay();
    if (!data.history[dayKey(t)]) t = startOfDay(t - 1); // la série tient jusqu'à ce soir
    while (data.history[dayKey(t)]) {
      n++;
      t = startOfDay(t - 1);
    }
    return n;
  },
  today() {
    return data.history[dayKey()] || { n: 0, ok: 0 };
  },
};

export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
