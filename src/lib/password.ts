import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
) => Promise<Buffer>

const KEY_LENGTH = 64
const SALT_LENGTH = 16
const SCHEME = 'scrypt'

/**
 * Hash password admin dengan scrypt (bawaan Node, tanpa dependency native).
 * Format: scrypt:<salt-base64url>:<hash-base64url>
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH)
  const hash = await scryptAsync(password, salt, KEY_LENGTH)
  return `${SCHEME}:${salt.toString('base64url')}:${hash.toString('base64url')}`
}

/** Cek password terhadap hash yang tersimpan. Selalu false kalau format rusak. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltPart, hashPart] = stored.split(':')
  if (scheme !== SCHEME || !saltPart || !hashPart) return false

  try {
    const salt = Buffer.from(saltPart, 'base64url')
    const expected = Buffer.from(hashPart, 'base64url')
    if (expected.length === 0) return false

    const actual = await scryptAsync(password, salt, expected.length)
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
