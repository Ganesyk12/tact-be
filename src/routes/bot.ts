import { Router } from 'express'
import { asyncHandler, requireString } from '../lib/http.ts'
import { normalizeText } from '../lib/moderation.ts'
import { prisma } from '../prisma.ts'

export const botRouter = Router()

// GET /api/bot — seluruh basis pengetahuan
botRouter.get(
  '/bot',
  asyncHandler(async (_req, res) => {
    const items = await prisma.botAnswer.findMany({ orderBy: { priority: 'asc' } })
    res.json({ items })
  }),
)

// POST /api/bot/ask { message }
botRouter.post(
  '/bot/ask',
  asyncHandler(async (req, res) => {
    const message = requireString((req.body as { message?: unknown })?.message, 'message', {
      min: 1,
      max: 300,
    })
    const normalized = normalizeText(message)
    const tokens = normalized.split(' ').filter((token) => token.length > 2)
    const answers = await prisma.botAnswer.findMany({ orderBy: { priority: 'asc' } })

    let best: (typeof answers)[number] | null = null
    let bestScore = 0

    for (const item of answers) {
      const question = normalizeText(item.question)
      let score = 0
      for (const token of tokens) {
        if (question.includes(token)) score += 1
      }
      for (const keyword of item.keywords) {
        if (normalized.includes(normalizeText(keyword))) score += 2
      }
      if (score > bestScore) {
        best = item
        bestScore = score
      }
    }

    res.json({
      answer: best?.answer ?? null,
      matched: best?.question ?? null,
      score: bestScore,
    })
  }),
)
