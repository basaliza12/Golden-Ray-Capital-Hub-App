export const SACCO_EMAIL_DOMAIN = 'goldenray.com';

/**
 * Generates an official SACCO primary email in the format:
 *   "firstname.surname@goldenray.com"
 * Normalizes accents/punctuation to lowercase ASCII tokens and appends
 * a numeric suffix only when another member already holds that address.
 */
export function buildPrimaryMemberEmail(
  fullName: string,
  existingEmails?: Iterable<string>
): string {
  const cleaned = (fullName || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  const tokens = cleaned
    .split(/\s+/)
    .map((part) => part.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);

  const firstName = tokens[0] || 'member';
  const surname = tokens.length > 1 ? tokens[tokens.length - 1] : '';
  const baseLocal = surname ? `${firstName}.${surname}` : firstName;

  const taken = new Set<string>();
  if (existingEmails) {
    for (const email of existingEmails) {
      if (typeof email === 'string' && email.trim()) {
        taken.add(email.trim().toLowerCase());
      }
    }
  }

  let candidate = `${baseLocal}@${SACCO_EMAIL_DOMAIN}`;
  let suffix = 2;
  while (taken.has(candidate)) {
    candidate = `${baseLocal}${suffix}@${SACCO_EMAIL_DOMAIN}`;
    suffix += 1;
  }

  return candidate;
}
