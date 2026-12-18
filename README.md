# CIVORA

CIVORA is a single-player environmental mini-game for Classes 1–4, built with Vite, React, TypeScript and server-side Gemini vision.

## Features

- One large “Let’s Play” button starts a randomly selected, school-safe mission
- Missions avoid repeating the previous mission when other choices are available
- Easy, medium and hard missions have 60-, 90- and 120-second timers
- Each turn allows three AI-checked photo attempts; server errors do not use a chance
- Browser camera capture and JPEG/PNG/WebP image upload
- Gemini Vision checks the actual mission target using a server-only API key
- Successful, missed and timed-out turns reset automatically for the next child
- No student-facing mission library, points, XP, badges, rankings or arcade games
- Responsive Multimedia Room layout with reduced-motion support

## Local development

Requirements: Node.js 22.6 or newer.

Install dependencies, then configure the server-side API key and run the local API:

```powershell
npm install
Copy-Item .env.example .env.local
# Edit .env.local and replace GEMINI_API_KEY with your valid Google AI Studio key.
npm run dev:api
```

Open http://localhost:3000. The local server serves the most recently built UI, `/api/demo` for missions and the retained `/api/classify` endpoint; it avoids Vercel's symlink-based runtime cache on Windows. Run `npm run build` after source changes and restart the local server. `.env.local` is ignored by git. Never prefix the key with `VITE_`.

## Gemini configuration

Supported variables:

- `GEMINI_API_KEY` — required server-side Google Gemini API key
- `GEMINI_MODEL` — optional, defaults to `gemini-3.5-flash-lite`
- `CIVORA_ALLOWED_ORIGIN` — optional exact allowed origin, for example `https://civora.example.com`

The game uses `/api/demo` to start a turn and verify photos. Each turn gets a fresh session, a server-enforced deadline and at most three AI responses. A photo must explicitly match the selected target and meet the 82% confidence threshold; photos are not stored. Uploaded images and model output are validated server-side. The legacy classification endpoint remains available to the preserved original site.

## Demo-mode limitations

This recovered workspace has no authentication provider or database. Mission definitions and active turn state live only in server memory and reset on server restart or serverless cold start. The game does not award points or retain a child's photo or mission result. Do not enter student personal information.

## Tests and checks

```powershell
npm run build
npm run typecheck:api
npm run lint
npm test
```

## Vercel deployment

1. Import the repository into Vercel.
2. Add `GEMINI_API_KEY` and optionally `GEMINI_MODEL` and `CIVORA_ALLOWED_ORIGIN` in Project Settings > Environment Variables.
3. Deploy. Vercel builds with `npm run build` and serves `api/classify.ts` and `api/demo.ts` as serverless functions. Demo state is temporary and is not suitable for real student rewards.

## Live AI testing

Live AI classification and challenge verification need a valid `GEMINI_API_KEY` configured locally or on Vercel. Tests cover server-side target verification thresholds, approved school missions, mission timers, attempt limits and the behavior when Gemini is unavailable; they do not upload student photos.
