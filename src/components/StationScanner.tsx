import { useEffect, useRef, useState } from 'react'
import { Camera, Check, ImagePlus, RefreshCw, ShieldCheck } from 'lucide-react'
import { sendDemoAction } from '../api'
import type { Challenge, MissionVerifyReply } from '../types'

interface StationScannerProps {
  challenge: Challenge
  sessionId: string
  remainingSeconds: number
  safetyNotice: string
  onVerified: (reply: MissionVerifyReply) => void
  onTimeout: () => void
}

function prepareImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Choose a JPEG, PNG, or WebP photo.'))
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('The photo is larger than 10 MB.'))
      return
    }

    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read this photo.'))
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => reject(new Error('Could not open this photo.'))
      image.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) {
          reject(new Error('This browser cannot prepare the photo.'))
          return
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.84))
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export default function StationScanner({
  challenge,
  sessionId,
  remainingSeconds,
  safetyNotice,
  onVerified,
  onTimeout,
}: StationScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const submitLock = useRef(false)
  const mounted = useRef(true)
  const [cameraOn, setCameraOn] = useState(false)
  const [image, setImage] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<MissionVerifyReply | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setCameraOn(false)
  }

  const startCamera = async () => {
    setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser.')
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setCameraOn(true)
    } catch (cameraError) {
      const errorName = cameraError instanceof Error ? cameraError.name : ''
      if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
        setError('Camera access is off. Ask your teacher to allow it, or upload a photo instead.')
      } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
        setError('This computer could not find a camera. You can upload a photo instead.')
      } else {
        setError(cameraError instanceof Error ? cameraError.message : 'Camera permission was not granted.')
      }
    }
  }

  const capture = () => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video?.videoWidth || !canvas) {
      setError('The camera is still waking up. Try again in a moment.')
      return
    }
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setError('This browser cannot capture the photo.')
      return
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    setImage(canvas.toDataURL('image/jpeg', 0.84))
    setResult(null)
    setError('')
    stopCamera()
  }

  const upload = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      const prepared = await prepareImage(file)
      setImage(prepared)
      setResult(null)
      stopCamera()
    } catch (imageError) {
      setError(imageError instanceof Error ? imageError.message : 'Could not prepare this photo.')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const verify = async () => {
    if (!image || submitLock.current) return
    if (remainingSeconds <= 0) {
      onTimeout()
      return
    }
    submitLock.current = true
    setSubmitting(true)
    setError('')
    try {
      const reply = await sendDemoAction<MissionVerifyReply>('missionVerify', sessionId, {
        challengeId: challenge.id,
        image: image.split(',')[1],
        mimeType: 'image/jpeg',
      })
      setResult(reply)
      onVerified(reply)
    } catch (verificationError) {
      const message = verificationError instanceof Error ? verificationError.message : 'AI verification failed.'
      if (/timer has expired|mission timer/i.test(message)) {
        onTimeout()
      } else if (/AI is not configured|temporarily unavailable/i.test(message)) {
        setError('The photo checker is taking a break. Your chance is safe—please ask your teacher.')
      } else {
        setError(`${message} Your chance is safe. Please try again.`)
      }
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  const retry = () => {
    setImage('')
    setResult(null)
    setError('')
  }

  return (
    <section className="station-scan-card" aria-label="Mission photo scan">
      <div className="station-scan-heading">
        <span className="eyebrow">📸 SHOW ME WHAT YOU FOUND!</span>
        <p>Take a photo from a safe distance. A teacher can help with the camera.</p>
      </div>
      <div className={`station-camera-shell ${cameraOn ? 'camera-is-on' : ''}`}>
        {image ? (
          <img className="station-photo-preview" src={image} alt={`Photo for ${challenge.title}`} />
        ) : (
          <video ref={videoRef} className={cameraOn ? 'station-camera-video active' : 'station-camera-video'} muted playsInline />
        )}
        {!cameraOn && !image && (
          <div className="station-camera-placeholder">
            <span className="station-camera-icon"><Camera size={43} /></span>
            <strong>Ready when you are!</strong>
            <span>Show the camera your {challenge.target}.</span>
          </div>
        )}
        <div className="station-scan-corners" aria-hidden="true"><i /><i /><i /><i /></div>
        <canvas ref={canvasRef} hidden />
      </div>
      <div className="station-camera-actions">
        {!image && !cameraOn && <button className="station-action-button camera-action" onClick={() => void startCamera()}><Camera size={23} /> OPEN CAMERA</button>}
        {cameraOn && <button className="station-action-button camera-action" onClick={capture}><Camera size={23} /> SNAP PHOTO!</button>}
        {!image && (
          <button className="station-action-button upload-action" onClick={() => fileRef.current?.click()} disabled={submitting}>
            <ImagePlus size={21} /> UPLOAD A PHOTO
          </button>
        )}
        {image && !result && (
          <>
            <button className="station-action-button verify-action" onClick={() => void verify()} disabled={submitting || remainingSeconds <= 0}>
              <ShieldCheck size={22} /> {submitting ? 'CHECKING PHOTO…' : 'CHECK MY PHOTO!'}
            </button>
            <button className="station-action-button upload-action" onClick={retry} disabled={submitting}><RefreshCw size={19} /> TAKE ANOTHER</button>
          </>
        )}
        {result && !result.accepted && <button className="station-action-button camera-action" onClick={retry}><RefreshCw size={20} /> TRY AGAIN!</button>}
        <input ref={fileRef} className="station-file-input" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => void upload(event.target.files?.[0])} />
      </div>
      {result && !result.accepted && result.status === 'active' && (
        <div className="station-try-again" role="status"><span>💚</span><p>{result.attemptsRemaining === 2 ? 'Oops! Not quite! Try once more! 😊' : 'Almost there! Give it another go! 🌟'}</p></div>
      )}
      {error && <div className="station-scan-error" role="alert">{error}</div>}
      <div className="station-safety-note"><ShieldCheck size={21} /><span>{safetyNotice}</span></div>
      {result?.accepted && <div className="station-verified-note"><Check size={19} /> A grown-up checked your discovery!</div>}
    </section>
  )
}
