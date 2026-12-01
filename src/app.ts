import cors from 'cors'
import express, { type RequestHandler } from 'express'
import { env } from './env.ts'
import { errorHandler, notFoundHandler } from './middleware/error.ts'
import { apiRouter } from './routes/index.ts'

const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = performance.now()
  res.on('finish', () => {
    const ms = Math.round(performance.now() - startedAt)
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`)
  })
  next()
}

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  const allowAll = env.corsOrigins.includes('*')
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowAll || env.corsOrigins.includes(origin)) {
          callback(null, true)
          return
        }
        callback(new Error(`Origin ${origin} tidak diizinkan oleh CORS`))
      },
      credentials: true,
    }),
  )

  app.use(express.json({ limit: '100kb' }))
  app.use(express.urlencoded({ extended: false, limit: '100kb' }))

  if (!env.isProd) app.use(requestLogger)

  app.get('/', (_req, res) => {
    res.json({
      name: 'TACT.id API',
      version: '0.1.0',
      docs: '/api',
      health: '/api/health',
    })
  })

  app.use('/api', apiRouter)
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
