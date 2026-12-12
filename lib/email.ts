/**
 * Normalise an email so OWNER_EMAILS matches however it was typed:
 * trims spaces and stray quotes, ignores case, and for Gmail ignores dots
 * and anything after "+" (googlemail.com counts as gmail.com).
 */
export function normEmail(raw: string | null | undefined): string {
  const s = String(raw || '').trim().replace(/^["'<\s]+|["'>\s]+$/g, '').toLowerCase();
  const at = s.lastIndexOf('@');
  if (at < 1) return s;
  let user = s.slice(0, at);
  let domain = s.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') user = user.split('+')[0].replace(/\./g, '');
  return `${user}@${domain}`;
}

/** Parse a list of emails separated by commas, semicolons, spaces or new lines. */
export function emailList(raw: string | null | undefined): string[] {
  return String(raw || '').replace(/^["']|["']$/g, '').split(/[,;\s]+/).map(normEmail).filter((x) => x.includes('@'));
}
