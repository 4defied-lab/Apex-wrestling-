/**
 * Email verification is not implemented. Any well-formed address can register.
 * The server does not send mail. A self-hosted checker can replace this later.
 *
 * Login email is trim + lowercase.
 * The canonical form is what bans stick to.
 * Every address drops a +tag. gmail.com and googlemail.com also drop dots
 * in the local part, and googlemail.com is folded to gmail.com.
 * Other providers keep dots, so jane.doe@yahoo.com is not jane.doe without the dot.
 */
export function loginEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function canonicalEmail(raw: string): string {
  const email = loginEmail(raw);
  const at = email.lastIndexOf('@');
  if (at <= 0 || at !== email.indexOf('@')) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  const plus = local.indexOf('+');
  if (plus >= 0) local = local.slice(0, plus);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replace(/\./g, '');
    domain = 'gmail.com';
  }
  return `${local}@${domain}`;
}

export function validEmail(raw: string): boolean {
  const email = loginEmail(raw);
  return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) && !email.includes('..');
}
