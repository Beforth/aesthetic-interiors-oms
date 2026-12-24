/** The names and username of a user account, the same rules the server uses (backend accounts/models.py). */

/** "ram.patil@gmail.com" -> "ram.patil" */
export function usernameFromEmail(email) {
  return String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._+-]/g, '');
}

export function joinName({ firstName, middleName, lastName }) {
  return [firstName, middleName, lastName].map((part) => String(part || '').trim()).filter(Boolean).join(' ');
}

/** The separate names of a user; one that only has a full name is split at the first space. */
export function namesOf(user) {
  if (user?.firstName !== undefined) {
    return { firstName: user.firstName || '', middleName: user.middleName || '', lastName: user.lastName || '' };
  }
  const [firstName = '', ...rest] = String(user?.name || '').trim().split(/\s+/);
  return { firstName, middleName: '', lastName: rest.join(' ') };
}

/** An error message for a username, or null. */
export function validateUsername(username) {
  const value = String(username || '').trim();
  if (!value) return 'Username is required';
  return /^[\w.+-]+$/.test(value) ? null : 'Use letters, numbers and . _ + - only (no spaces or @)';
}
