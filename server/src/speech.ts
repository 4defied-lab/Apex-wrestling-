const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
  '|': 'i',
  '+': 't',
};

const HOMO: Record<string, string> = {
  а: 'a',
  е: 'e',
  о: 'o',
  р: 'p',
  с: 'c',
  х: 'x',
  у: 'y',
  і: 'i',
  ї: 'i',
  α: 'a',
  ο: 'o',
};

const compiled = new Map<string, RegExp>();

/** Lowercase, strip accents, map leet and lookalike letters. Punctuation becomes a space. */
export function normalizeForScan(text: string): string {
  const stripped = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
  let out = '';
  for (const ch of stripped.toLowerCase()) {
    const mapped = HOMO[ch] ?? LEET[ch] ?? ch;
    if (mapped >= 'a' && mapped <= 'z') out += mapped;
    else out += ' ';
  }
  return out;
}

function wordPattern(word: string): string {
  const letters = [...word].filter((ch) => ch >= 'a' && ch <= 'z').join('');
  if (!letters) return '';
  const groups: string[] = [];
  let index = 0;
  while (index < letters.length) {
    const ch = letters[index];
    let count = 1;
    while (letters[index + count] === ch) count += 1;
    index += count;
    groups.push(`${ch}(?:[^a-z]{0,3}${ch}){${count - 1},}`);
  }
  return groups.join('[^a-z]{0,3}');
}

function regexFor(term: string): RegExp | null {
  const cached = compiled.get(term);
  if (cached) return cached;
  const words = term.trim().toLowerCase().split(/\s+/).map(wordPattern).filter(Boolean);
  if (words.length === 0) return null;
  const body = words.join('[^a-z]{1,5}');
  const regex = new RegExp(`(?:^|[^a-z])(?:${body})s?(?:[^a-z]|$)`, 'i');
  compiled.set(term, regex);
  return regex;
}

/** First matching term, or null. Matching is whole-word after normalisation. */
export function findHateSpeech(text: string, terms: readonly string[]): string | null {
  const scanned = normalizeForScan(text);
  for (const term of terms) {
    const regex = regexFor(term);
    if (regex?.test(scanned)) return term;
  }
  return null;
}
