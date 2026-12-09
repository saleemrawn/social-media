import bcrypt from 'bcrypt';

/** Spec section 2: bcrypt cost factor 12. */
const BCRYPT_ROUNDS = 12;
const DUMMY_PASSWORD = 'odin-timing-equalizer';

let dummyHash: Promise<string> | undefined;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/**
 * Checks a password against a stored hash. With no hash (unknown account) it still runs one
 * bcrypt comparison at the same cost, so response time doesn't reveal whether the account exists.
 */
export async function checkPassword(password: string, hash: string | undefined): Promise<boolean> {
  if (hash !== undefined) return bcrypt.compare(password, hash);
  dummyHash ??= bcrypt.hash(DUMMY_PASSWORD, BCRYPT_ROUNDS);
  await bcrypt.compare(password, await dummyHash);
  return false;
}
