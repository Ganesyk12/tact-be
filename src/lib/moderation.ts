import { prisma } from '../prisma.ts'

let cache: { at: number; words: string[] } | null = null
const CACHE_TTL = 60_000

/** Kata terlarang diambil dari tabel dan di-cache 1 menit. */
export async function getBannedWords(): Promise<string[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL) return cache.words

  const rows = await prisma.bannedWord.findMany({
    where: { isActive: true },
    select: { word: true },
  })
  const words = rows.map((row) => row.word.toLowerCase())
  cache = { at: Date.now(), words }
  return words
}

export function clearBannedWordsCache() {
  cache = null
}

/** Samakan dengan logika MessageWall.vue di frontend. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[@$!.,_~*#^%]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/\s+/g, ' ')
    .trim()
}

export function containsBannedWord(text: string, words: string[]): string | null {
  const normalized = normalizeText(text)
  for (const word of words) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(normalized)) return word
  }
  return null
}
