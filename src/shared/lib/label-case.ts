/**
 * Input labels start every word with a capital letter (owner instruction, 2026-12-14). The rest of the word is
 * left as written so acronyms such as PHP, TIN and ID keep their letters.
 */
export function labelCase(text: string): string {
  return text.replace(/(^|\s)(\p{L})/gu, (_match, space: string, letter: string) => `${space}${letter.toUpperCase()}`);
}
