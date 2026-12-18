import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import classify from '../api/classify.ts'
import demo from '../api/demo.ts'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distRoot = resolve(projectRoot, 'dist')
const maxRequestBytes = 15 * 1024 * 1024
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

class RequestTooLargeError extends Error {}

function readRequestBody(request) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let size = 0
    let tooLarge = false

    request.on('data', (chunk) => {
      size += chunk.length
      if (size > maxRequestBytes) {
        tooLarge = true
        chunks.length = 0
      } else if (!tooLarge) {
        chunks.push(chunk)
      }
    })
    request.on('end', () => {
      if (tooLarge) {
        rejectBody(new RequestTooLargeError('Request body exceeds the local limit.'))
        return
      }
      resolveBody(Buffer.concat(chunks).toString('utf8'))
    })
    request.on('error', rejectBody)
  })
}

async function serveApi(request, response, handler) {
  if (request.method === 'POST') {
    try {
      request.body = await readRequestBody(request)
    } catch (error) {
      if (error instanceof RequestTooLargeError) {
        response.writeHead(413, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ error: error.message }))
        return
      }
      throw error
    }
  }

  let statusCode = 200
  await handler(request, {
    status(code) {
      statusCode = code
      return this
    },
    setHeader(name, value) {
      response.setHeader(name, value)
    },
    end(body) {
      response.statusCode = statusCode
      response.end(body)
    },
  })
}

async function serveStatic(request, response, pathname) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' })
    response.end()
    return
  }

  let requestedPath
  try {
    requestedPath = decodeURIComponent(pathname)
  } catch {
    response.writeHead(400)
    response.end('Invalid URL path.')
    return
  }

  const indexPath = requestedPath.endsWith('/') ? `${requestedPath}index.html` : requestedPath
  const filePath = resolve(distRoot, `.${indexPath}`)
  const pathFromRoot = relative(distRoot, filePath)
  if (pathFromRoot.startsWith(`..${sep}`) || pathFromRoot === '..') {
    response.writeHead(403)
    response.end('Forbidden.')
    return
  }

  let content
  let servedPath = filePath
  try {
    content = await readFile(filePath)
  } catch (error) {
    if (error.code !== 'ENOENT' || extname(filePath)) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500)
      response.end('File not found.')
      return
    }
    servedPath = resolve(distRoot, 'index.html')
    content = await readFile(servedPath)
  }

  response.writeHead(200, {
    'Content-Type': contentTypes[extname(servedPath)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  })
  response.end(request.method === 'HEAD' ? undefined : content)
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || '/', 'http://localhost')
    if (url.pathname === '/api/classify' || url.pathname === '/api/demo') {
      await serveApi(request, response, url.pathname === '/api/classify' ? classify : demo)
      return
    }
    if (url.pathname.startsWith('/api/')) {
      response.writeHead(404, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ error: 'API route not found.' }))
      return
    }
    await serveStatic(request, response, url.pathname)
  } catch (error) {
    console.error('Local development server request failed:', error)
    if (!response.headersSent) response.writeHead(500)
    response.end('Internal server error.')
  }
})

const port = Number(process.env.PORT || 3000)
server.listen(port, '127.0.0.1', () => {
  console.log(`CIVORA local server listening on http://localhost:${port}`)
})
