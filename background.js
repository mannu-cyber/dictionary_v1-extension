/**
 * background.js — Shabdh Word Intelligence
 * Service Worker: handles all cross-origin API fetches to avoid CORS issues.
 *
 * APIs (both free, no key required):
 *  1. Free Dictionary API  → definitions, POS, phonetics, synonyms, antonyms
 *     https://api.dictionaryapi.dev/api/v2/entries/en/{word}
 *
 *  2. MyMemory Translation → Hindi meaning
 *     https://api.mymemory.translated.net/get?q={word}&langpair=en|hi
 *     Free tier: 5,000 words/day. Add ?key=YOUR_KEY for 10,000/day.
 *
 * Message protocol:
 *   Request : { type: "SHABDH_LOOKUP", word: string }
 *   Response: { word, dictionary, hindi, errors }
 */

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "SHABDH_LOOKUP") return false;

  const word = (message.word || "").trim();
  if (!word) {
    sendResponse({ error: "Empty word." });
    return false;
  }

  // Async: fetch both in parallel, respond when both settle
  performLookup(word).then(sendResponse).catch(err => {
    sendResponse({ error: err.message });
  });

  return true; // keeps the message channel open for async sendResponse
});

/* ─── Main orchestrator ─────────────────────────────────────────────── */
async function performLookup(word) {
  const [dictSettled, hindiSettled] = await Promise.allSettled([
    fetchDictionary(word),
    fetchHindi(word)
  ]);

  return {
    word,
    dictionary: dictSettled.status  === "fulfilled" ? dictSettled.value  : null,
    hindi:      hindiSettled.status === "fulfilled" ? hindiSettled.value : null,
    errors: {
      dictionary: dictSettled.status  === "rejected" ? dictSettled.reason?.message  : null,
      hindi:      hindiSettled.status === "rejected" ? hindiSettled.reason?.message : null
    }
  };
}

/* ─── Free Dictionary API ───────────────────────────────────────────── */
async function fetchDictionary(word) {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
  const res = await fetch(url);

  if (res.status === 404) throw new Error(`"${word}" not found in dictionary.`);
  if (!res.ok)            throw new Error(`Dictionary API ${res.status}`);

  const data = await res.json();
  if (!Array.isArray(data) || !data.length) throw new Error("Empty response.");

  const entry = data[0];

  // Best phonetic text
  const phonetic =
    entry.phonetic ||
    (entry.phonetics || []).find(p => p.text)?.text ||
    "";

  // Collect all meanings (limit 3 POS, 2 defs each for performance)
  const meanings = (entry.meanings || []).slice(0, 3).map(m => {
    const synonyms = dedupeArr([
      ...(m.synonyms || []),
      ...(m.definitions || []).flatMap(d => d.synonyms || [])
    ]).slice(0, 8);

    const antonyms = dedupeArr([
      ...(m.antonyms || []),
      ...(m.definitions || []).flatMap(d => d.antonyms || [])
    ]).slice(0, 8);

    return {
      partOfSpeech: m.partOfSpeech || "",
      definitions: (m.definitions || []).slice(0, 2).map(d => ({
        definition: d.definition || "",
        example:    d.example    || ""
      })),
      synonyms,
      antonyms
    };
  });

  // Aggregate all synonyms / antonyms across meanings for the summary row
  const allSynonyms = dedupeArr(meanings.flatMap(m => m.synonyms)).slice(0, 6);
  const allAntonyms = dedupeArr(meanings.flatMap(m => m.antonyms)).slice(0, 6);

  return { phonetic, meanings, allSynonyms, allAntonyms };
}

/* ─── MyMemory Hindi Translation ────────────────────────────────────── */
async function fetchHindi(word) {
  // langpair: en (English) → hi (Hindi)
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=en%7Chi`;
  const res = await fetch(url);

  if (!res.ok) throw new Error(`Translation API ${res.status}`);

  const data = await res.json();
  if (data.responseStatus !== 200 && data.responseStatus !== "200") {
    throw new Error(data.responseDetails || "Translation failed.");
  }

  const translated = (data.responseData?.translatedText || "").trim();
  // MyMemory sometimes echoes back the original word if no translation found
  if (!translated || translated.toLowerCase() === word.toLowerCase()) {
    throw new Error("Hindi translation unavailable.");
  }

  // Also grab alternates if present
  const matches = (data.matches || [])
    .filter(m => m.translation && m.translation.toLowerCase() !== word.toLowerCase())
    .slice(0, 3)
    .map(m => m.translation);

  return { primary: translated, alternates: [...new Set(matches)] };
}

/* ─── Utilities ─────────────────────────────────────────────────────── */
function dedupeArr(arr) {
  return [...new Set((arr || []).filter(Boolean))];
}
