// AI topic helper: asks Groq for a word list on any theme, then cleans it with
// the same rules as hand-made packs. The key is the GROQ_API_KEY secret.
import {
  PACK_ICONS, PACK_LIMITS, checkText, cleanText, parseWordLines, screenWords, wordKey,
} from '../public/js/shared/packs-core.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
// Tried in order, so the helper keeps working if Groq retires a model.
// Set a GROQ_MODEL variable on the Worker to try a different model first.
const MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
const WANT = 24;

const LANG_NAME = { en: 'English', es: 'Spanish (Spain)', fr: 'French (France)' };
const RATING_RULE = {
  family: 'Everything must be suitable for young children: nothing scary, violent, romantic, rude or about alcohol.',
  standard: 'Keep it suitable for a mixed group of teenagers and adults: no swearing, sex or drugs.',
  adult: 'This is for adults, so cheeky party topics are fine, but nothing explicit, hateful or about real private people.',
};

export class AiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** The instructions sent to the model. */
export function buildPrompt(theme, lang, rating) {
  return [
    {
      role: 'system',
      content: `You write word lists for a party game like "find the imposter". Everyone but the imposter sees a secret word from the list and says one-word clues about it, so the words must be things a group of friends would know and could give clues about.
Reply with JSON only, in exactly this shape:
{"name": "short pack name", "icon": "one emoji", "words": [{"word": "...", "hint": "..."}]}
Rules:
- Write every word, hint and the name in ${LANG_NAME[lang]}.
- Give ${WANT} different words that fit the theme: well-known characters, places, objects, events or ideas. Mix easy and harder ones.
- Each word is at most ${PACK_LIMITS.wordMax} characters. No numbering, no explanations.
- Each hint is one to three words (at most ${PACK_LIMITS.hintMax} characters) that loosely points towards the word for the imposter WITHOUT giving it away or using the word itself.
- The name is at most ${PACK_LIMITS.nameMax} characters.
- The icon is the best match from this list: ${PACK_ICONS.join(' ')}
- ${RATING_RULE[rating]}
- Never include full names of private people, addresses, phone numbers or links. Famous people and fictional characters are fine.
- If the theme is hateful, sexual, about harming people, or not suitable for the audience above, reply {"error": "unsuitable"} instead.`,
    },
    { role: 'user', content: `Theme: ${theme}` },
  ];
}

/** Pulls the JSON object out of the model's reply. */
export function readReply(text) {
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}

/** Turns the model's JSON into a clean pack draft, or throws AiError. */
export function cleanResult(data, theme, rating) {
  if (!data || typeof data !== 'object') throw new AiError('The AI gave a muddled answer. Try again.', 502);
  if (data.error) throw new AiError('The AI won\'t make a pack about that. Try a different topic.');
  const lines = (Array.isArray(data.words) ? data.words : []).slice(0, 60).map((w) => {
    if (typeof w === 'string') return w.replace(/\|/g, ' ');
    const word = String((w && w.word) || '').replace(/\|/g, ' ');
    const hint = String((w && w.hint) || '').replace(/\|/g, ' ');
    // A hint that gives the word away is no use to the imposter.
    const leaks = hint && wordKey(word).length > 2 && wordKey(hint).includes(wordKey(word));
    return hint && !leaks ? `${word}|${hint}` : word;
  });
  // Words cut short by the length limit would be wrong, so drop them instead.
  const words = parseWordLines(lines.filter((l) => l.split('|')[0].trim().length <= PACK_LIMITS.wordMax).join('\n'));
  const { ok } = screenWords(words, rating);
  if (ok.length < PACK_LIMITS.minWords) throw new AiError('The AI couldn\'t think of enough words for that. Try a different topic.');
  let name = cleanText(data.name, PACK_LIMITS.nameMax);
  if (name.length < PACK_LIMITS.nameMin || checkText(name, rating)) name = cleanText(theme, PACK_LIMITS.nameMax);
  const icon = PACK_ICONS.includes(String(data.icon || '').trim()) ? String(data.icon).trim() : '🎲';
  return { name, icon, words: ok.slice(0, 40) };
}

/** Asks Groq. `fetcher` is swappable for tests. */
export async function askGroq(env, theme, lang, rating, fetcher = fetch) {
  const models = [...new Set([env.GROQ_MODEL, ...MODELS].filter(Boolean))];
  let lastError = null;
  for (const model of models) {
    let res;
    try {
      res = await fetcher(env.GROQ_URL || GROQ_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model, messages: buildPrompt(theme, lang, rating), temperature: 0.8, max_tokens: 4000,
          response_format: { type: 'json_object' },
          // gpt-oss "thinks" before answering; a little is plenty here and halves the cost.
          ...(model.includes('gpt-oss') ? { reasoning_effort: 'low' } : {}),
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new AiError('The AI took too long to answer. Try again.', 504);
    }
    // Each model has its own free allowance (per minute and per day), so try the next one.
    if (res.status === 429) { lastError = new AiError('The AI helper is busy right now. Try again in a few minutes.', 429); continue; }
    if (res.status === 401 || res.status === 403) throw new AiError('The AI helper isn\'t set up properly on this site.', 503);
    if (!res.ok) {
      // A retired or unknown model: try the next one.
      lastError = new AiError('The AI helper isn\'t working right now. Try again later.', 502);
      if (res.status === 404 || res.status === 400) continue;
      throw lastError;
    }
    let body;
    try { body = await res.json(); } catch { throw new AiError('The AI gave a muddled answer. Try again.', 502); }
    const text = body && body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content;
    const data = readReply(text);
    // Now and then a model garbles its answer: ask the next one.
    if (!data) { lastError = new AiError('The AI gave a muddled answer. Try again.', 502); continue; }
    return cleanResult(data, theme, rating);
  }
  throw lastError || new AiError('The AI helper isn\'t working right now. Try again later.', 502);
}
