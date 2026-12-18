import { GoogleGenAI } from '@google/genai'

type Classification = {
  objectName: string
  isWaste: boolean
  material: string
  category: 'COMPOSTABLE' | 'RECYCLABLE' | 'REUSABLE' | 'HAZARDOUS' | 'GENERAL WASTE' | 'UNKNOWN'
  confidence: number
  explanation: string
  disposalAdvice: string
  reuseSuggestion: string | null
  warnings: string[]
  needsReview: boolean
}

const allowedCategories = new Set([
  'COMPOSTABLE',
  'RECYCLABLE',
  'REUSABLE',
  'HAZARDOUS',
  'GENERAL WASTE',
  'UNKNOWN',
])

const rateBuckets = new Map<string, { count: number; expires: number }>()

const json = (res: any, status: number, body: unknown) => {
  res.status(status)
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

const validateResult = (value: unknown): Classification => {
  if (!value || typeof value !== 'object') throw new Error('The AI returned an invalid response.')
  const item = value as Record<string, unknown>
  if (
    typeof item.objectName !== 'string' ||
    typeof item.isWaste !== 'boolean' ||
    typeof item.material !== 'string' ||
    typeof item.category !== 'string' ||
    !allowedCategories.has(item.category) ||
    typeof item.confidence !== 'number' ||
    item.confidence < 0 ||
    item.confidence > 1 ||
    typeof item.explanation !== 'string' ||
    typeof item.disposalAdvice !== 'string' ||
    typeof item.needsReview !== 'boolean' ||
    !Array.isArray(item.warnings)
  ) {
    throw new Error('The AI response did not match the required classification format.')
  }
  return {
    objectName: item.objectName.slice(0, 120),
    isWaste: item.isWaste,
    material: item.material.slice(0, 120),
    category: item.category as Classification['category'],
    confidence: item.confidence,
    explanation: item.explanation.slice(0, 1200),
    disposalAdvice: item.disposalAdvice.slice(0, 1200),
    reuseSuggestion: typeof item.reuseSuggestion === 'string' ? item.reuseSuggestion.slice(0, 600) : null,
    warnings: item.warnings.filter((warning): warning is string => typeof warning === 'string').slice(0, 8),
    needsReview: item.needsReview || item.category === 'UNKNOWN',
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' })

  const allowedOrigin = process.env.CIVORA_ALLOWED_ORIGIN
  if (allowedOrigin) {
    const origin = req.headers.origin
    if (origin && origin !== allowedOrigin) return json(res, 403, { error: 'Origin not allowed.' })
  }

  const forwarded = req.headers['x-forwarded-for']
  const clientId = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : String(req.socket?.remoteAddress || 'local')
  const now = Date.now()
  const bucket = rateBuckets.get(clientId)
  if (!bucket || bucket.expires <= now) {
    rateBuckets.set(clientId, { count: 1, expires: now + 60_000 })
  } else {
    bucket.count += 1
    if (bucket.count > 20) return json(res, 429, { error: 'Too many requests. Please wait before scanning again.' })
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return json(res, 503, {
      error: 'Live AI is not configured. Set GEMINI_API_KEY on the server and redeploy.',
    })
  }

  let body = req.body
  if (typeof body === 'string') {
    try { body = JSON.parse(body) } catch { return json(res, 400, { error: 'Invalid JSON request.' }) }
  }

  if (!body?.image || typeof body.image !== 'string') {
    return json(res, 400, { error: 'An image is required.' })
  }
  if (body.mimeType !== 'image/jpeg' && body.mimeType !== 'image/png' && body.mimeType !== 'image/webp') {
    return json(res, 400, { error: 'Unsupported image type.' })
  }
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(body.image)) {
    return json(res, 400, { error: 'Invalid image data.' })
  }
  const imageBytes = Buffer.from(body.image, 'base64')
  if (imageBytes.length < 100) return json(res, 400, { error: 'The image is too small or empty.' })
  if (imageBytes.length > 10 * 1024 * 1024) return json(res, 413, { error: 'Image exceeds the 10 MB limit.' })

  const prompt = `You are CIVORA, an environmentally responsible waste identification assistant for India.
Analyse the single primary visible object in this image.
Do not guess. If the object or material is unclear, use UNKNOWN / needs review.
Consider contamination, material type, local collection rules, and whether an object can safely be reused.
Do not encourage opening, dismantling, mixing, burning or experimenting with hazardous items.
For hazardous items, recommend an authorised municipal or manufacturer collection route.
Return only valid JSON, with no markdown, using exactly these keys:
objectName (string), isWaste (boolean), material (string), category (one of COMPOSTABLE, RECYCLABLE, REUSABLE, HAZARDOUS, GENERAL WASTE, UNKNOWN),
confidence (number between 0 and 1, meaning model-reported confidence only),
explanation (string), disposalAdvice (string), reuseSuggestion (string or null),
warnings (array of strings), needsReview (boolean).
Important: keep advice concise and appropriate for visitors.`

  try {
    const ai = new GoogleGenAI({ apiKey })
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
    const response = await ai.models.generateContent({
      model,
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: body.mimeType, data: body.image } },
          { text: prompt },
        ],
      }],
    })
    const text = response.text
    if (!text) throw new Error('The AI provider returned no text.')
    const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
    let parsed: unknown
    try {
      parsed = JSON.parse(cleaned)
    } catch {
      const first = cleaned.indexOf('{')
      const last = cleaned.lastIndexOf('}')
      if (first === -1 || last === -1) throw new Error('The AI returned unreadable JSON.')
      parsed = JSON.parse(cleaned.slice(first, last + 1))
    }
    return json(res, 200, { result: validateResult(parsed) })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI classification failed.'
    console.error('CIVORA classification failed:', message)
    return json(res, 502, { error: 'The AI service is temporarily unavailable. Please try again.' })
  }
}
