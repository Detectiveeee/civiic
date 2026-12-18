import assert from 'node:assert/strict'
import test from 'node:test'
import handler, { createStationMissionSession, evaluateVerification, settleStationMissionAttempt } from '../api/demo.ts'

const studentId = 'a4d913f1-1290-4b1f-8bf5-4c62c1e650fb'

async function request(method, url, body) {
  let statusCode = 200
  const headers = {}
  let responseBody = ''
  await handler(
    { method, url, headers: {}, body: body === undefined ? undefined : JSON.stringify(body), socket: { remoteAddress: '127.0.0.1' } },
    {
      status(code) {
        statusCode = code
        return this
      },
      setHeader(name, value) {
        headers[name] = value
      },
      end(value = '') {
        responseBody = value
      },
    },
  )
  return { statusCode, headers, body: JSON.parse(responseBody || '{}') }
}

test('demo state contains the school-safe starter mission collection', async () => {
  const response = await request('GET', `/api/demo?studentId=${studentId}`)
  assert.equal(response.statusCode, 200)
  assert.equal(response.body.mode, 'demo')
  assert.ok(response.body.challenges.length >= 40)
  assert.ok(response.body.challenges.every((challenge) => challenge.requiresAi))
  assert.equal(response.body.challenges.find((challenge) => challenge.id === 'nature-explorer').stationEligible, true)
  assert.equal(response.body.challenges.find((challenge) => challenge.id === 'general-waste').stationEligible, false)
  assert.equal(response.body.safetyNotice.includes('Do not touch'), true)
})

test('teacher demo can create safe missions but unsafe object targets are rejected', async () => {
  const unsafe = await request('POST', '/api/demo', {
    action: 'create',
    title: 'Find broken glass',
    target: 'broken glass',
    category: 'NATURAL OBJECTS',
    difficulty: 'easy',
    points: 20,
    xp: 20,
    status: 'active',
  })
  assert.equal(unsafe.statusCode, 400)

  const created = await request('POST', '/api/demo', {
    action: 'create',
    title: 'School leaf',
    target: 'fallen leaf',
    category: 'NATURAL OBJECTS',
    difficulty: 'easy',
    points: 20,
    xp: 25,
    status: 'active',
  })
  assert.equal(created.statusCode, 201)
  assert.equal(created.body.challenge.requiresAi, true)
  assert.equal(created.body.challenge.points, 20)
})

test('a submitted photo cannot earn rewards when server-side AI verification is unavailable', async () => {
  const originalKey = process.env.GEMINI_API_KEY
  delete process.env.GEMINI_API_KEY
  try {
    const start = await request('POST', '/api/demo', {
      action: 'start',
      studentId,
      challengeId: 'nature-explorer',
    })
    assert.equal(start.statusCode, 200)

    const image = Buffer.alloc(100, 1).toString('base64')
    const verification = await request('POST', '/api/demo', {
      action: 'verify',
      studentId,
      challengeId: 'nature-explorer',
      image,
      mimeType: 'image/jpeg',
    })
    assert.equal(verification.statusCode, 503)

    const progress = await request('GET', `/api/demo?studentId=${studentId}`)
    assert.equal(progress.body.progress.points, 0)
    assert.equal(progress.body.progress.xp, 0)
  } finally {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = originalKey
  }
})

test('school game sessions use difficulty timers and never reset their three attempts', async () => {
  const easy = createStationMissionSession('nature-explorer', 'easy', 1000)
  assert.equal(easy.deadlineAt, 61_000)
  assert.equal(easy.attemptsRemaining, 3)

  const firstMiss = settleStationMissionAttempt(easy, false, 2000)
  const secondMiss = settleStationMissionAttempt(firstMiss, false, 3000)
  const lastMiss = settleStationMissionAttempt(secondMiss, false, 4000)
  assert.equal(firstMiss.attemptsRemaining, 2)
  assert.equal(secondMiss.attemptsRemaining, 1)
  assert.equal(lastMiss.attemptsRemaining, 0)
  assert.equal(lastMiss.status, 'failed')
  assert.equal(settleStationMissionAttempt(lastMiss, false, 5000).attemptsRemaining, 0)

  const medium = createStationMissionSession('cardboard-box', 'medium', 1000)
  const hard = createStationMissionSession('mission', 'hard', 1000)
  assert.equal(medium.deadlineAt, 91_000)
  assert.equal(hard.deadlineAt, 121_000)
  assert.equal(settleStationMissionAttempt(easy, false, easy.deadlineAt).status, 'expired')
})

test('station missions only start approved missions and starting again is idempotent', async () => {
  const sessionId = 'c0741db3-110b-4b1f-b55f-bbc06e8b5a65'
  const start = await request('POST', '/api/demo', {
    action: 'missionStart',
    studentId: sessionId,
    challengeId: 'nature-explorer',
  })
  assert.equal(start.statusCode, 200)
  assert.equal(start.body.durationSeconds, 60)
  assert.equal(start.body.attemptsRemaining, 3)

  const retryStart = await request('POST', '/api/demo', {
    action: 'missionStart',
    studentId: sessionId,
    challengeId: 'nature-explorer',
  })
  assert.equal(retryStart.statusCode, 200)
  assert.equal(retryStart.body.deadlineAt, start.body.deadlineAt)

  const unavailable = await request('POST', '/api/demo', {
    action: 'missionStart',
    studentId: 'c0741db3-110b-4b1f-b55f-bbc06e8b5a66',
    challengeId: 'general-waste',
  })
  assert.equal(unavailable.statusCode, 404)
})

test('an unavailable Gemini check does not consume a school-game chance', async () => {
  const originalKey = process.env.GEMINI_API_KEY
  const sessionId = 'c0741db3-110b-4b1f-b55f-bbc06e8b5a67'
  delete process.env.GEMINI_API_KEY
  try {
    const start = await request('POST', '/api/demo', {
      action: 'missionStart',
      studentId: sessionId,
      challengeId: 'nature-explorer',
    })
    const image = Buffer.alloc(100, 1).toString('base64')
    const check = await request('POST', '/api/demo', {
      action: 'missionVerify',
      studentId: sessionId,
      challengeId: 'nature-explorer',
      image,
      mimeType: 'image/jpeg',
    })
    const resume = await request('POST', '/api/demo', {
      action: 'missionStart',
      studentId: sessionId,
      challengeId: 'nature-explorer',
    })
    assert.equal(start.statusCode, 200)
    assert.equal(check.statusCode, 503)
    assert.equal(resume.body.attemptsRemaining, 3)
    assert.equal(resume.body.deadlineAt, start.body.deadlineAt)
  } finally {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = originalKey
  }
})

test('verification requires a clear match above threshold and no safety warning', () => {
  const accepted = evaluateVerification({
    verified: true,
    detected_object: 'fallen leaf',
    confidence: 0.9,
    explanation: 'A fallen leaf is clearly visible.',
    safety_warning: null,
  })
  assert.equal(accepted.accepted, true)

  const unclear = evaluateVerification({
    verified: true,
    detected_object: 'possible leaf',
    confidence: 0.6,
    explanation: 'The object is unclear.',
    safety_warning: null,
  })
  assert.equal(unclear.accepted, false)

  const unsafe = evaluateVerification({
    verified: true,
    detected_object: 'leaf near broken glass',
    confidence: 0.99,
    explanation: 'A leaf and broken glass are visible.',
    safety_warning: 'Broken glass is visible.',
  })
  assert.equal(unsafe.accepted, false)

  const wrongTarget = evaluateVerification({
    verified: false,
    detected_object: 'plastic bottle',
    confidence: 0.99,
    explanation: 'The requested leaf is not visible.',
    safety_warning: null,
  })
  assert.equal(wrongTarget.accepted, false)
})

test('arcade rewards are computed on the server and awarded once per game per day', async () => {
  const answers = [
    { id: 'banana-peel', category: 'COMPOSTABLE' },
    { id: 'plastic-bottle', category: 'RECYCLABLE' },
    { id: 'glass-jar', category: 'REUSABLE' },
    { id: 'used-battery', category: 'HAZARDOUS' },
    { id: 'clean-cardboard', category: 'RECYCLABLE' },
    { id: 'chip-packet', category: 'GENERAL WASTE' },
  ]
  const first = await request('POST', '/api/demo', { action: 'arcade', studentId, game: 'waste-battle', answers })
  const second = await request('POST', '/api/demo', { action: 'arcade', studentId, game: 'waste-battle', answers })
  assert.equal(first.statusCode, 200)
  assert.equal(first.body.xp, 10)
  assert.equal(second.body.xp, 0)
  assert.equal(second.body.awarded, false)
})
