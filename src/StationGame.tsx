import { motion } from 'framer-motion'
import { ArrowRight, Clock3, Leaf, ShieldCheck, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadDemoState, sendDemoAction } from './api'
import StationScanner from './components/StationScanner'
import type { Challenge, DemoState, MissionSessionReply, MissionVerifyReply } from './types'

type GameStep = 'home' | 'reveal' | 'instructions' | 'playing' | 'success' | 'failed' | 'timeout'

const celebrations = [
  'YAAAAAY! YOU DID IT! 🎉',
  'SUPERSTAR! YOU’RE AMAZING! ⭐',
  'WOW! WHAT A CLEVER EARTH HERO! 🌍',
  'FANTASTIC WORK! THE PLANET THANKS YOU! 💚',
  'BRILLIANT! YOU’RE A NATURE DETECTIVE! 🔍',
  'HOORAY! MISSION COMPLETED! 🚀',
]

const missionDurations = { easy: 60, medium: 90, hard: 120 } as const

function randomItem<T>(items: T[]) {
  return items[Math.floor(Math.random() * items.length)]
}

function randomId() {
  return crypto.randomUUID()
}

function formatTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function formatMissionDuration(seconds: number) {
  if (seconds % 60 === 0) {
    const minutes = seconds / 60
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  }
  return `${seconds} seconds`
}

function missionEmoji(target: string, category: Challenge['category']) {
  const value = target.toLowerCase()
  if (value.includes('leaf')) return '🍃'
  if (value.includes('petal') || value.includes('flower')) return '🌸'
  if (value.includes('twig')) return '🌿'
  if (value.includes('stone')) return '🪨'
  if (value.includes('seed') || value.includes('pine cone')) return '🌰'
  if (value.includes('plant pot')) return '🪴'
  if (value.includes('plant')) return '🌱'
  if (value.includes('bottle')) return '🧃'
  if (value.includes('cardboard') || value.includes('box')) return '📦'
  if (value.includes('newspaper') || value.includes('paper')) return '📄'
  if (value.includes('cup')) return '🥤'
  if (value.includes('carton')) return '🧃'
  if (value.includes('notebook')) return '📓'
  if (value.includes('pencil')) return '✏️'
  if (value.includes('cloth bag')) return '🛍️'
  if (value.includes('bin') || value.includes('dustbin')) return '♻️'
  if (value.includes('tap') || value.includes('light')) return '💧'
  if (category === 'NATURAL OBJECTS') return '🍃'
  if (category === 'RECYCLABLE OBJECTS') return '♻️'
  if (category === 'REUSABLE OBJECTS') return '✏️'
  return '🌍'
}

export default function StationGame() {
  const [lookupId] = useState(randomId)
  const [data, setData] = useState<DemoState | null>(null)
  const [step, setStep] = useState<GameStep>('home')
  const [mission, setMission] = useState<Challenge | null>(null)
  const [sessionId, setSessionId] = useState('')
  const [deadlineAt, setDeadlineAt] = useState(0)
  const [durationSeconds, setDurationSeconds] = useState(60)
  const [now, setNow] = useState(0)
  const [attemptsRemaining, setAttemptsRemaining] = useState(3)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [celebration, setCelebration] = useState('')
  const previousMissionId = useRef('')
  const activeSessionId = useRef('')
  const revealTimer = useRef<number | null>(null)

  const returnHome = useCallback(() => {
    activeSessionId.current = ''
    setStep('home')
    setMission(null)
    setSessionId('')
    setDeadlineAt(0)
    setAttemptsRemaining(3)
    setStarting(false)
    setError('')
  }, [])

  useEffect(() => {
    let active = true
    void loadDemoState(lookupId).then((state) => {
      if (active) setData(state)
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'The game could not load.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [lookupId])

  useEffect(() => {
    if (step !== 'playing' || !deadlineAt) return
    const updateClock = () => {
      const currentTime = Date.now()
      setNow(currentTime)
      if (currentTime >= deadlineAt) setStep('timeout')
    }
    updateClock()
    const interval = window.setInterval(updateClock, 200)
    return () => window.clearInterval(interval)
  }, [deadlineAt, step])

  useEffect(() => {
    if (step !== 'success' && step !== 'failed' && step !== 'timeout') return
    const timer = window.setTimeout(returnHome, 5000)
    return () => window.clearTimeout(timer)
  }, [returnHome, step])

  useEffect(() => () => {
    if (revealTimer.current !== null) window.clearTimeout(revealTimer.current)
  }, [])

  const startNewGame = () => {
    if (!data) return
    setError('')
    const pool = data.challenges.filter((challenge) => challenge.stationEligible && challenge.status === 'active')
    const choices = pool.length > 1
      ? pool.filter((challenge) => challenge.id !== previousMissionId.current)
      : pool
    const selected = randomItem(choices)
    if (!selected) {
      setError('The next adventure is not ready yet. Please ask your teacher for help.')
      return
    }

    const nextSessionId = randomId()
    activeSessionId.current = nextSessionId
    previousMissionId.current = selected.id
    setSessionId(nextSessionId)
    setMission(selected)
    setDeadlineAt(0)
    setDurationSeconds(missionDurations[selected.difficulty] || 60)
    setAttemptsRemaining(3)
    setCelebration('')
    setStep('reveal')
    revealTimer.current = window.setTimeout(() => {
      setStep((current) => current === 'reveal' ? 'instructions' : current)
    }, 1650)
  }

  const acceptMission = async () => {
    if (!mission || !sessionId || starting) return
    setStarting(true)
    setError('')
    try {
      const reply = await sendDemoAction<MissionSessionReply>('missionStart', sessionId, { challengeId: mission.id })
      if (activeSessionId.current !== sessionId) return
      setDeadlineAt(reply.deadlineAt)
      setDurationSeconds(reply.durationSeconds)
      setAttemptsRemaining(reply.attemptsRemaining)
      setNow(Date.now())
      setStep('playing')
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : 'Could not start this mission.')
    } finally {
      setStarting(false)
    }
  }

  const handleVerification = (reply: MissionVerifyReply, submittedSessionId: string) => {
    if (activeSessionId.current !== submittedSessionId) return
    setAttemptsRemaining(reply.attemptsRemaining)
    if (reply.status === 'success') {
      setCelebration(randomItem(celebrations))
      setStep('success')
    } else if (reply.status === 'failed') {
      setStep('failed')
    } else if (reply.status === 'expired') {
      setStep('timeout')
    }
  }

  const remainingSeconds = deadlineAt ? Math.max(0, Math.ceil((deadlineAt - now) / 1000)) : durationSeconds
  const timeProgress = durationSeconds > 0 ? Math.max(0, Math.min(100, remainingSeconds / durationSeconds * 100)) : 0
  const isLowTime = remainingSeconds <= 15

  return (
    <div className={`station-app station-${step}`}>
      <div className="station-decorations" aria-hidden="true">
        <span className="station-cloud cloud-one">☁️</span>
        <span className="station-cloud cloud-two">☁️</span>
        <span className="station-leaf leaf-one">🍃</span>
        <span className="station-leaf leaf-two">🌿</span>
        <span className="station-star star-one">✨</span>
        <span className="station-star star-two">⭐</span>
      </div>
      <header className="station-header">
        <div className="station-brand"><span className="station-brand-mark"><Leaf size={24} /></span><span>CIVORA</span></div>
      </header>

      <main className="station-main">
        {loading && <div className="station-loading"><EarthMascot mood="curious" /><strong>Getting your adventure ready…</strong></div>}
        {!loading && error && step === 'home' && (
          <div className="station-load-error" role="alert">
            <EarthMascot mood="curious" />
            <h1>Oops! Let’s get a grown-up.</h1>
            <p>{error}</p>
            <button className="play-again-button" onClick={() => window.location.reload()}>TRY AGAIN <ArrowRight size={22} /></button>
          </div>
        )}
        {!loading && !error && step === 'home' && (
          <motion.section className="home-screen" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} key="home">
            <div className="home-copy">
              <span className="station-kicker"><Sparkles size={18} /> READY, EARTH HERO?</span>
              <h1>HEY, LITTLE<br /><em>EARTH HERO!</em><span>🌍</span></h1>
              <p>Ready for a super-fun eco adventure?</p>
              <div className="home-promise"><ShieldCheck size={23} /><span>One surprise mission. Three chances.<br />Explore safely and have fun!</span></div>
              <button className="lets-play-button" onClick={startNewGame} disabled={!data}>
                LET’S PLAY! <span>🚀</span>
              </button>
              <small className="home-safety">Look carefully. Snap from a safe distance. Never touch.</small>
            </div>
            <div className="home-mascot-stage">
              <div className="mascot-halo" />
              <EarthMascot mood="excited" />
              <span className="mascot-flower">🌼</span>
              <span className="mascot-recycling">♻️</span>
              <div className="mascot-speech">Let’s help our planet! <span>💚</span></div>
            </div>
          </motion.section>
        )}

        {!loading && step === 'reveal' && mission && (
          <motion.section className="reveal-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} key="reveal">
            <span className="station-kicker"><Sparkles size={19} /> A SURPRISE ADVENTURE IS COMING!</span>
            <EarthMascot mood="curious" />
            <div className="mission-spin-stack" aria-hidden="true">
              <div className="spin-card spin-card-back">🍃</div>
              <div className="spin-card spin-card-middle">🌸</div>
              <motion.div className="spin-card spin-card-front" animate={{ rotate: [0, 360], scale: [1, 1.12, 1] }} transition={{ duration: 1.15, repeat: Infinity, ease: 'linear' }}>{missionEmoji(mission.target, mission.category)}</motion.div>
            </div>
            <h1>YOUR MISSION IS…</h1>
            <p>Get ready, little explorer!</p>
          </motion.section>
        )}

        {!loading && step === 'instructions' && mission && (
          <motion.section className="mission-reveal-screen" initial={{ opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1 }} key="instructions">
            <EarthMascot mood="curious" />
            <span className="station-kicker">YOUR MISSION IS…</span>
            <article className={`mission-reveal-card reveal-${mission.difficulty}`}>
              <div className="mission-illustration">{missionEmoji(mission.target, mission.category)}</div>
              <span className={`mission-difficulty difficulty-${mission.difficulty}`}>{mission.difficulty.toUpperCase()} ADVENTURE</span>
              <h1>{mission.title}</h1>
              <p className="mission-target">FIND: <strong>{mission.target}</strong></p>
              <p className="mission-description">{mission.description}</p>
            </article>
            <div className="mission-ready-line">Can you find one? <strong>⏱️ {formatMissionDuration(missionDurations[mission.difficulty])}</strong></div>
            {error && <p className="station-inline-error" role="alert">{error}</p>}
            <button className="accept-mission-button" onClick={() => void acceptMission()} disabled={starting}>
              {starting ? 'GETTING READY…' : 'LET’S DO THIS!'} <span>💪</span>
            </button>
          </motion.section>
        )}

        {!loading && step === 'playing' && mission && (
          <motion.section className="playing-screen" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} key="playing">
            <div className={`mission-timer-card ${isLowTime ? 'timer-low' : ''}`}>
              <span className="timer-label"><Clock3 size={23} /> TIME LEFT</span>
              <strong className="timer-digits" role="timer" aria-label={`${remainingSeconds} seconds remaining`}>{formatTime(remainingSeconds)}</strong>
              <div className="timer-track"><i style={{ width: `${timeProgress}%` }} /></div>
              {isLowTime && <span className="timer-kind-warning">You’re doing great—keep going! 🌟</span>}
            </div>
            <div className="playing-title">
              <div><span className="station-kicker">YOUR SURPRISE MISSION</span><h1>{mission.title}</h1><p>Find <strong>{mission.target}</strong>, then show me!</p></div>
              <EarthMascot mood="encouraging" />
            </div>
            <div className="attempts-panel" aria-label={`${attemptsRemaining} of 3 photo chances remaining`}>
              <strong>YOUR PHOTO CHANCES</strong>
              <div>{Array.from({ length: 3 }, (_, index) => <span key={index} aria-hidden="true">{index < attemptsRemaining ? '❤️' : '🤍'}</span>)}</div>
              <small>Three chances. You’ve got this!</small>
            </div>
            <StationScanner
              key={sessionId}
              challenge={mission}
              sessionId={sessionId}
              remainingSeconds={remainingSeconds}
              safetyNotice={data?.safetyNotice || 'Photograph from a safe distance. Never touch, move, or collect anything.'}
              onVerified={(reply) => handleVerification(reply, sessionId)}
              onTimeout={() => {
                if (activeSessionId.current === sessionId) setStep('timeout')
              }}
            />
          </motion.section>
        )}

        {!loading && (step === 'success' || step === 'failed' || step === 'timeout') && (
          <motion.section className={`ending-screen ending-${step}`} initial={{ opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1 }} key={step}>
            {step === 'success' ? (
              <>
                <CelebrationConfetti />
                <EarthMascot mood="happy" />
                <span className="ending-sparkle">🎉</span>
                <h1>{celebration}</h1>
                <p>You found the right thing. The planet is smiling because of you!</p>
              </>
            ) : step === 'failed' ? (
              <>
                <EarthMascot mood="encouraging" />
                <span className="ending-sparkle">💚</span>
                <h1>GOOD TRY, LITTLE EXPLORER!</h1>
                <p>Every try helps us learn something new!</p>
              </>
            ) : (
              <>
                <EarthMascot mood="encouraging" />
                <span className="ending-sparkle">⏰</span>
                <h1>TIME’S UP!</h1>
                <p>That was a great attempt! Ready for another adventure?</p>
              </>
            )}
            <div className="next-explorer-note"><span className="next-progress" /> NEXT EXPLORER, YOU’RE UP SOON!</div>
            <button className="play-again-button" onClick={returnHome}>BACK TO LET’S PLAY <ArrowRight size={23} /></button>
          </motion.section>
        )}
      </main>
      <footer className="station-footer"><span>🌱</span> Every little discovery helps our planet <span>🌱</span></footer>
    </div>
  )
}

function EarthMascot({ mood }: { mood: 'excited' | 'curious' | 'encouraging' | 'happy' }) {
  return (
    <div className={`earth-mascot mascot-${mood}`} role="img" aria-label={`Earth mascot looks ${mood}`}>
      <span className="mascot-globe">🌍</span>
      <span className="mascot-eyes"><i /><i /></span>
      <span className="mascot-mouth" />
      {mood === 'happy' && <span className="mascot-cheeks"><i /><i /></span>}
    </div>
  )
}

function CelebrationConfetti() {
  return <div className="station-confetti" aria-hidden="true">{Array.from({ length: 54 }, (_, index) => (
    <i key={index} style={{ left: `${(index * 37) % 100}%`, animationDelay: `${(index % 9) * 0.13}s`, rotate: `${(index * 29) % 360}deg` }} />
  ))}</div>
}
