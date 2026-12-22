/** Player-chosen display names may not impersonate a game master. */
export const GM_RESERVED = 'Names starting with GM- are reserved';

/** True when the name, after leading whitespace, starts with GM- in any case. */
export function isReservedGmName(name: string): boolean {
  return name.trimStart().toLowerCase().startsWith('gm-');
}
