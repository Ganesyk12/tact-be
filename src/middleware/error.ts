import type { ErrorRequestHandler, RequestHandler } from 'express'
import { Prisma } from '@prisma/client'
import { env } from '../env.ts'
import { ApiError } from '../lib/http.ts'

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan`))
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({
      error: { message: err.message, ...(err.details ? { details: err.details } : {}) },
    })
    return
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({ error: { message: 'Data sudah ada (duplikat)', code: err.code } })
      return
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: { message: 'Data tidak ditemukan', code: err.code } })
      return
    }
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: { message: 'JSON tidak valid' } })
    return
  }

  console.error('[error]', err)
  res.status(500).json({
    error: {
      message: 'Terjadi kesalahan pada server',
      ...(env.isProd ? {} : { debug: err instanceof Error ? err.message : String(err) }),
    },
  })
}
