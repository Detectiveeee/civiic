export type ChallengeCategory =
  | 'NATURAL OBJECTS'
  | 'RECYCLABLE OBJECTS'
  | 'REUSABLE OBJECTS'
  | 'WASTE SEGREGATION'
  | 'ECO-AWARENESS'

export type ChallengeStatus = 'active' | 'upcoming' | 'completed'
export type Difficulty = 'easy' | 'medium' | 'hard'

export interface Challenge {
  id: string
  title: string
  description: string
  target: string
  category: ChallengeCategory
  difficulty: Difficulty
  points: number
  xp: number
  timeLimitMinutes: number | null
  maxParticipants: number | null
  requiresAi: true
  stationEligible: boolean
  status: ChallengeStatus
  participantCount: number
  completionCount: number
  completedByMe: boolean
}

export interface Achievement {
  id: string
  name: string
  detail: string
  target: number
  progress: number
  unlocked: boolean
}

export interface ProgressEvent {
  kind: 'challenge' | 'arcade'
  title: string
  category: ChallengeCategory | 'ARCADE'
  points: number
  xp: number
  createdAt: number
}

export interface Progress {
  displayName: string
  points: number
  xp: number
  level: {
    name: string
    minXp: number
    next: string | null
    nextXp: number
    progress: number
  }
  completedCount: number
  completedIds: string[]
  achievements: Achievement[]
  recent: ProgressEvent[]
}

export interface LeaderboardEntry {
  rank: number
  displayName: string
  xp: number
  points: number
  completed: number
}

export interface DemoState {
  mode: 'demo'
  safetyNotice: string
  confidenceThreshold: number
  totalParticipants: number
  challenges: Challenge[]
  progress: Progress
  leaderboard: LeaderboardEntry[]
  leaderboardPeriod: 'daily' | 'weekly' | 'all'
}

export interface Verification {
  verified: boolean
  detected_object: string
  confidence: number
  explanation: string
  safety_warning: string | null
  accepted: boolean
  reason: string
}

export interface MissionSessionReply {
  deadlineAt: number
  durationSeconds: number
  attemptsRemaining: number
}

export interface MissionVerifyReply {
  verification: Verification
  accepted: boolean
  attemptsRemaining: number
  deadlineAt: number
  status: 'active' | 'success' | 'failed' | 'expired'
}
