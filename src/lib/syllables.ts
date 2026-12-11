/**
 * Estimativa de sílabas por grupos de vogais. Heurística simples e independente da língua
 * (funciona razoavelmente em português, espanhol e inglês); não é fonética exata.
 * Serve apenas para repartir o tempo de uma linha entre palavras, em vez de usar o nº de letras.
 */
const VOWELS = /[aeiouyáàâãäåéèêëíìîïóòôõöúùûüæœ]+/gi;

export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!w) return 1;
  if (/^\d+$/.test(w)) return 1;
  const groups = w.match(VOWELS);
  return Math.max(1, groups ? groups.length : 1);
}
