const MONTHS: Record<string, number> = {
  januari: 1,
  februari: 2,
  maret: 3,
  april: 4,
  mei: 5,
  juni: 6,
  juli: 7,
  agustus: 8,
  september: 9,
  oktober: 10,
  november: 11,
  desember: 12,
}

/** "30 Mei 2024" -> "2024-05-30" */
export function parseIdDate(text: string): string | null {
  const m = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/)
  if (!m) return null
  const month = MONTHS[m[2]!.toLowerCase()]
  if (!month) return null
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`
}

/** "Jumat, 17 April 2026 • 16.30 – 20.30 WIB" -> ISO dengan offset +07:00 */
export function parseEventLine(line: string): {
  startsAt: string | null
  endsAt: string | null
} {
  const date = parseIdDate(line)
  if (!date) return { startsAt: null, endsAt: null }
  const times = [...line.matchAll(/(\d{1,2})[.:](\d{2})/g)].map((m) => ({
    h: Number(m[1]),
    m: Number(m[2]),
  }))
  const toIso = (t: { h: number; m: number } | undefined) =>
    t
      ? `${date}T${String(t.h).padStart(2, '0')}:${String(t.m).padStart(2, '0')}:00+07:00`
      : null
  return { startsAt: toIso(times[0]), endsAt: toIso(times[1]) }
}

/** "Show / Stage" -> "show-stage" */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
