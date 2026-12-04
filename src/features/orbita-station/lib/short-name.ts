/** "Maria Silva" vira "Maria S.". Nome que é só telefone vira "Cliente": o número não sai do servidor (spec 0121, RNF-4). */
export function shortLeadName(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => /\p{L}/u.test(word));
  if (words.length === 0 || /^sem nome$/i.test(name.trim())) return "Cliente";
  return words.length > 1 ? `${words[0]} ${words[words.length - 1][0].toUpperCase()}.` : words[0];
}
