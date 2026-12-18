import type { DemoState, LeaderboardEntry, Progress } from './types'

const studentStorageKey = 'civora-demo-student-v1'

export function getStudentId() {
  try {
    const stored = localStorage.getItem(studentStorageKey)
    if (stored && /^[a-f\d-]{36}$/i.test(stored)) return stored
    const id = crypto.randomUUID()
    localStorage.setItem(studentStorageKey, id)
    return id
  } catch {
    return crypto.randomUUID()
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text()
  let payload: unknown
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    throw new Error('The server returned an unreadable response.')
  }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload
      ? String(payload.error)
      : `Request failed (${response.status}).`
    throw new Error(message)
  }
  return payload as T
}

export async function loadDemoState(studentId: string, period: 'daily' | 'weekly' | 'all' = 'all') {
  const response = await fetch(`/api/demo?studentId=${encodeURIComponent(studentId)}&period=${period}`)
  return parseResponse<DemoState>(response)
}

export async function sendDemoAction<T>(
  action: string,
  studentId: string,
  values: Record<string, unknown> = {},
) {
  const response = await fetch('/api/demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, studentId, ...values }),
  })
  return parseResponse<T>(response)
}

export interface DemoActionReply {
  progress?: Progress
  leaderboard?: LeaderboardEntry[]
}
