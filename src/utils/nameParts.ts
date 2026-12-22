export interface NameParts {
  firstName: string;
  middleName: string;
  surname: string;
}

/**
 * Splits a legacy full name string into First Name, Middle Name, and Surname.
 * - 1 word: firstName
 * - 2 words: firstName, surname
 * - 3+ words: firstName, middleName (middle words joined), surname (last word)
 */
export function splitFullName(fullName?: string | null): NameParts {
  const parts = (fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return { firstName: '', middleName: '', surname: '' };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], middleName: '', surname: '' };
  }
  if (parts.length === 2) {
    return { firstName: parts[0], middleName: '', surname: parts[1] };
  }
  return {
    firstName: parts[0],
    middleName: parts.slice(1, -1).join(' '),
    surname: parts[parts.length - 1],
  };
}

/**
 * Resolves NameParts preferring explicit fields and falling back to splitting fullName.
 */
export function resolveNameParts(
  record?: {
    firstName?: string | null;
    middleName?: string | null;
    surname?: string | null;
    name?: string | null;
    fullName?: string | null;
  } | null
): NameParts {
  if (!record) return { firstName: '', middleName: '', surname: '' };
  const hasExplicit = Boolean(
    record.firstName?.trim() || record.middleName?.trim() || record.surname?.trim()
  );
  if (hasExplicit) {
    return {
      firstName: (record.firstName || '').trim(),
      middleName: (record.middleName || '').trim(),
      surname: (record.surname || '').trim(),
    };
  }
  return splitFullName(record.fullName ?? record.name ?? '');
}

/**
 * Joins First Name, Middle Name, and Surname into a normalized full name string.
 */
export function composeFullName(
  firstName?: string | null,
  middleName?: string | null,
  surname?: string | null
): string {
  return [firstName, middleName, surname]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ');
}
