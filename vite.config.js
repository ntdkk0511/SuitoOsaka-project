import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

const surveyLogPath = path.resolve(process.cwd(), 'data', 'survey_responses.txt')

function formatSurveyResponse(response) {
  const submittedAt = response.submittedAt ? new Date(response.submittedAt) : new Date()
  const timestamp = Number.isNaN(submittedAt.getTime()) ? new Date() : submittedAt
  const formattedTimestamp = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'medium', hour12: false,
  }).format(timestamp).replace('T', ' ')
  const answers = response.answers && typeof response.answers === 'object' ? response.answers : {}
  const formatValue = value => Array.isArray(value) ? value.join('、') : (value == null || value === '' ? '（未回答）' : String(value).replace(/[\r\n]+/g, ' '))
  return [
    `--- ${formattedTimestamp} ---`,
    `ID: ${formatValue(response.id || response.surveyId)}`,
    `言語: ${formatValue(response.language)}`,
    `Q1: 年齢 ${formatValue(answers.q1_age)} / 居住地 ${formatValue(answers.q1_residence)}`,
    ...Array.from({ length: 5 }, (_, index) => `Q${index + 2}: ${formatValue(answers[`q${index + 2}`])}`),
    '',
  ].join('\n')
}

function surveyLogPlugin() {
  const handleRequest = (req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/survey-log') return next()
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('Allow', 'POST')
      res.end('Method Not Allowed')
      return
    }
    let body = ''
    req.setEncoding('utf8')
    req.on('data', chunk => { body += chunk })
    req.on('end', async () => {
      try {
        const response = JSON.parse(body)
        await mkdir(path.dirname(surveyLogPath), { recursive: true })
        await appendFile(surveyLogPath, `${formatSurveyResponse(response)}\n`, { encoding: 'utf8' })
        res.statusCode = 201
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end('{"saved":true}')
      } catch {
        res.statusCode = 400
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end('{"saved":false}')
      }
    })
  }
  return {
    name: 'survey-log',
    configureServer(server) { server.middlewares.use(handleRequest) },
    configurePreviewServer(server) { server.middlewares.use(handleRequest) },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), surveyLogPlugin()],
  build: {
    // Mapbox GL の ESM 配布コード本体は分割不能な大きなモジュールを含む。
    // gzip後は約452KBのため、このライブラリ単体に合わせて警告閾値を調整する。
    chunkSizeWarningLimit: 1800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'map-vendor', test: /node_modules[\\/](mapbox-gl|@mapbox|@maplibre)[\\/]/, priority: 20 },
            { name: 'firebase-auth', test: /node_modules[\\/](@firebase[\\/]auth|firebase[\\/]auth)[\\/]/, priority: 30 },
            { name: 'firebase-firestore', test: /node_modules[\\/](@firebase[\\/]firestore|firebase[\\/]firestore)[\\/]/, priority: 30 },
            { name: 'firebase-core', test: /node_modules[\\/](@firebase[\\/]app|firebase[\\/]app)[\\/]/, priority: 25 },
            { name: 'firebase-vendor', test: /node_modules[\\/](@firebase|firebase)[\\/]/, priority: 20, maxSize: 400_000 },
            { name: 'vendor', test: /node_modules[\\/]/, maxSize: 400_000, priority: 10 },
          ],
        },
      },
    },
  },
})
