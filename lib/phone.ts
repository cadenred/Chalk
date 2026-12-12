/** Ghana-first phone helpers shared by the login page and the server. */
export function toE164(s: string): string | null {
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '233' + d.slice(1);
  if (d.length === 9) d = '233' + d;
  return d.length >= 11 && d.length <= 15 ? '+' + d : null;
}

/** Accounts are phone + password with no SMS, stored in Supabase as an email-style login. */
export function loginEmail(e164: string): string {
  return `${e164.replace(/\D/g, '')}@phone.chalk.app`;
}
