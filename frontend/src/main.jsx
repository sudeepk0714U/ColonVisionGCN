import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowRight,
  CirclePlay,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Pause,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './style.css'
import { api } from './api'
import mark from './mark.svg'
import Workspace from './Workspace'

function Brand() {
  return (
    <div className="brand">
      <img width="43" height="43" src={mark} alt="" />
      Colon<span>XAI</span>
    </div>
  )
}

const slides = [
  [
    'Explainable AI',
    'See beyond the image.',
    'Explore endoscopy images with AI classification, visual heatmaps, and clear explanations.',
  ],
  [
    'Visual attribution',
    'See what shaped the score.',
    'Switch between the original image and Grad-CAM to explore which regions influenced the model.',
  ],
  [
    'Private workspace',
    'Return to your research.',
    'Revisit saved images, scores, and explanations in your encrypted analysis history.',
  ],
]

function Showcase() {
  const [active, change] = useState(0)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [tag, title, body] = slides[active]
  return (
    <aside className={'showcase slide-' + active + (paused ? ' paused' : '')}>
      <div className="anatomy" aria-hidden="true">
        <div className="beam" />
        <i className="target" />
        <i className="target second" />
      </div>
      <button
        className="motion"
        aria-label={paused ? 'Resume animation' : 'Pause animation'}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>
      <div className="copy">
        <div key={active} className="entrance" aria-live="polite">
          <div className="eyebrow">{tag}</div>
          <h2>{title}</h2>
          <p>{body}</p>
        </div>
        <div className="slide-controls">
          {slides.map(([name], i) => (
            <button
              key={name}
              onClick={() => change(i)}
              aria-label={name}
              aria-pressed={i === active}
            />
          ))}
          <button aria-label="Previous feature" onClick={() => change((active + 2) % 3)}>
            <ArrowLeft size={19} />
          </button>
          <button aria-label="Next feature" onClick={() => change((active + 1) % 3)}>
            <ArrowRight size={19} />
          </button>
        </div>
      </div>
    </aside>
  )
}

function Help({ close }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-label="Workspace help" onClose={close}>
      <div className="row">
        <h2>Workspace help</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <h3>Getting started</h3>
      <p>
        Create an account with an email and password to upload de-identified images and save
        results. Demo mode runs six sample images without saving a history.
      </p>
      <h3>Signing in</h3>
      <p>
        Use the email you registered on this server. Passwords are case-sensitive. This local
        version has no email recovery, so save your password in a password manager.
      </p>
      <h3>Data and privacy</h3>
      <p>
        Emails, images and analysis results are encrypted on the server with AES-256-GCM. Passwords
        are hashed. Amazon Bedrock Guardrails receives your question before the AI provider and
        checks the reply before display. The provider receives approved questions, recent chat
        checked under the current policy, scores and heatmap details. Older messages remain visible
        but are excluded from new requests. Images stay on this server. Leave out personal details.
        Your encrypted chat is deleted with its analysis.
      </p>
      <h3>Research use only</h3>
      <p>
        The model always selects one of six classes, even for an unrelated image. Its predictions
        and explanations cannot establish a diagnosis.
      </p>
    </dialog>
  )
}

function Auth({ onStart, openHelp, session, initial }) {
  const [register, setRegister] = useState(initial)
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onStart(await api(register ? 'auth/register' : 'auth/login', new FormData(event.target)))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="auth">
      <section className="sign">
        <Brand />
        <div className="form-area">
          <form onSubmit={submit} className="entrance" key={register}>
            <h1>{register ? 'Create account' : 'Welcome back'}</h1>
            <p>
              {register
                ? 'Set up your private ColonXAI workspace.'
                : 'Sign in to your ColonXAI workspace.'}
            </p>
            <label>
              Email address
              <span className="input">
                <Mail />
                <input
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  maxLength={254}
                />
              </span>
            </label>
            <label>
              Password
              <span className="input">
                <LockKeyhole />
                <input
                  name="password"
                  type={visible ? 'text' : 'password'}
                  required
                  maxLength={256}
                  minLength={register ? 8 : 1}
                  placeholder={register ? 'At least 8 characters' : 'Enter your password'}
                  autoComplete={register ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  aria-label={visible ? 'Hide password' : 'Show password'}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </span>
            </label>
            <div className="row options">
              <label>
                <input type="checkbox" name="remember" value="yes" />
                Remember me
              </label>
              <button type="button" className="link" onClick={openHelp}>
                Need help?
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="primary">
              {register ? 'Create account' : 'Sign in'}
              {busy ? <LoaderCircle className="spin" /> : <ArrowRight />}
            </button>
            <div className="divider">or</div>
            <button
              className="outline"
              type="button"
              disabled={busy}
              onClick={() => onStart({ ...session, demo: true })}
            >
              <CirclePlay />
              Explore demo
            </button>
            <div className="switch">
              {register ? 'Already have an account?' : 'Don’t have an account?'}{' '}
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => {
                  setRegister(!register)
                  setVisible(false)
                  setError('')
                }}
              >
                {register ? 'Sign in' : 'Create account'}
              </button>
            </div>
          </form>
        </div>
        <div className="auth-foot">
          <ShieldCheck size={16} /> AES-256 encrypted <i /> Research use only
        </div>
      </section>
      <Showcase />
    </main>
  )
}

function App() {
  const [session, setSession] = useState(null)
  const [help, setHelp] = useState(false)
  const [register, setRegister] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    api('session')
      .then(setSession)
      .catch(() => setFailed(true))
  }, [])
  if (failed)
    return (
      <div className="splash">
        <Brand />
        <p>Couldn’t reach Django.</p>
        <button className="outline" onClick={() => location.reload()}>
          Retry
        </button>
      </div>
    )
  if (!session)
    return (
      <div className="splash">
        <Brand />
        <LoaderCircle className="spin" />
      </div>
    )
  const openHelp = () => setHelp(true)
  async function leave(create = false) {
    const next = session.demo
      ? { ...session, demo: false }
      : await api('auth/logout', new FormData())
    setRegister(create)
    setSession(next)
  }
  return (
    <>
      {session.email || session.demo ? (
        <Workspace {...{ session, leave, openHelp }} brand={<Brand />} />
      ) : (
        <Auth {...{ session, openHelp }} onStart={setSession} initial={register} />
      )}
      {help && <Help close={() => setHelp(false)} />}
    </>
  )
}

createRoot(document.getElementById('root')).render(<App />)
