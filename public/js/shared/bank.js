// Brings together the word lists and question lists for every language.
// Category ids are the same in every language, so settings (and offline
// codes) work whatever language the words are in.
import { CATEGORIES as EN } from './words.js';
import { CATEGORIES as ES } from './words-es.js';
import { CATEGORIES as FR } from './words-fr.js';
import { QUESTIONS_EN, parseQuestions } from './questions.js';
import { QUESTIONS_ES, QUESTIONS_FR } from './questions-intl.js';

// Order matters: the index is stored in offline codes (2 bits, so max 4).
export const LANGS = [
  { id: 'en', name: 'English', flag: '🇬🇧' },
  { id: 'es', name: 'Español', flag: '🇪🇸' },
  { id: 'fr', name: 'Français', flag: '🇫🇷' },
];

const WORDS = { en: EN, es: ES, fr: FR };
const QUESTIONS = { en: QUESTIONS_EN, es: QUESTIONS_ES, fr: QUESTIONS_FR };

export const CATEGORY_IDS = EN.map((c) => c.id);
export const ADULT_IDS = EN.filter((c) => c.adult).map((c) => c.id);

for (const [lang, cats] of Object.entries(WORDS)) {
  const ids = cats.map((c) => c.id).join();
  if (ids !== CATEGORY_IDS.join()) throw new Error(`Word bank "${lang}" must have the same topics, in the same order, as English`);
}

export function categoriesFor(lang = 'en') { return WORDS[lang] || EN; }
export function questionPool(lang = 'en', content = 'standard') { return parseQuestions(QUESTIONS[lang] || QUESTIONS_EN, content); }
export function allBanks() { return { WORDS, QUESTIONS }; }
