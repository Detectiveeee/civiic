# CIVORA

CIVORA is an exhibition-ready AI waste identification platform built with Vite, React, TypeScript and Vercel serverless functions.

## Features

- Browser camera capture and JPEG/PNG/WebP image upload
- Gemini Vision classification through a server-only API key
- Structured five-category waste results with confidence, disposal advice and warnings
- Manual correction feedback stored in the browser session
- Waste Battle, Eco Challenge and Waste Detective games
- Session-only impact metrics and unlockable achievements
- Responsive premium interface with reduced-motion support

## Local development

Requirements: Node.js 20 or newer.

Install dependencies and configure the server-side API key:

```powershell
npm install
Copy-Item .env.example .env.local
# Edit .env.local and replace GEMINI_API_KEY with your valid Google AI Studio key.
npm run dev:api
```

`npm run dev:api` serves the existing `dist` frontend and the `/api/classify` function locally, without Vercel's symlink-based runtime cache. It requires Node.js 22.6 or newer. Use `npx vercel dev` for Vercel's full local runtime. `.env.local` is ignored by git. Never prefix the key with `VITE_`.

## Gemini configuration

Supported variables:

- `GEMINI_API_KEY` — required server-side Google Gemini API key
- `GEMINI_MODEL` — optional, defaults to `gemini-3.5-flash-lite`
- `CIVORA_ALLOWED_ORIGIN` — optional exact allowed origin, for example `https://civora.example.com`

The browser calls `POST /api/classify`. The API validates MIME type, size and response structure, applies a basic per-IP rate limit, and never stores uploaded images.

## Vercel deployment

1. Import the repository into Vercel.
2. Add `GEMINI_API_KEY` and optionally `GEMINI_MODEL` and `CIVORA_ALLOWED_ORIGIN` in Project Settings > Environment Variables.
3. Deploy. Vercel builds with `npm run build` and serves `api/classify.ts` as a serverless function.

## Live AI testing

Live classification cannot be verified until a valid `GEMINI_API_KEY` is configured locally or on Vercel.
