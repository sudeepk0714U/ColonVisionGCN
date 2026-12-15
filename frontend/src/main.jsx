import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  CirclePlay,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './style.css'
import { api } from './api'
import mark from './mark.svg'
import Workspace from './Workspace'
import Recovery from './Recovery'
import ThemeToggle, { useTheme } from './ThemeToggle'
import './edition.css'

function Brand() {
  return (
    <div className="brand">
      <img width="43" height="43" src={mark} alt="" />
      Colon<span>XAI</span>
    </div>
  )
}

// Offset contour rings suggest the folds of an endoscopic field of view.
const Plate = React.memo(function Plate() {
  return (
    <aside className="plate" aria-label="Endoscopy research">
      <span>Endoscopy &nbsp; / &nbsp; Research archive</span>
      <svg viewBox="-300 -300 600 600" fill="none" aria-hidden="true">
        {Array.from({ length: 78 }, (_, i) => {
          const t = i / 77
          const path = Array.from({ length: 241 }, (_, j) => {
            const a = (j * Math.PI) / 120
            const r =
              (32 + t * 268) *
              (1 +
                0.086 * Math.cos(3 * a + t * 4) +
                0.052 * Math.sin(5 * a - t * 3) +
                0.033 * Math.sin(8 * a + t * 5))
            return (
              (j ? 'L' : 'M') +
              ((1 - t) * 42 + r * Math.cos(a)).toFixed(1) +
              ' ' +
              ((t - 1) * 22 + r * Math.sin(a)).toFixed(1)
            )
          }).join(' ')
          return (
            <path key={i} d={path + 'Z'} stroke="currentColor" strokeWidth={i % 10 === 0 ? 2 : 1} />
          )
        })}
      </svg>
      <div>
        <h2>
          Endoscopic image
          <br />
          analysis
        </h2>
        <p>Compare class scores and inspect the regions that influenced each prediction.</p>
      </div>
    </aside>
  )
})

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
        Use the email you registered on this server. Passwords are case-sensitive. Save your
        recovery code from the account menu. Use it with Forgot password to reset your password.
      </p>
      <h3>Data and privacy</h3>
      <p>
        Emails, images and analysis results are encrypted on the server with AES-256-GCM. Passwords
        are hashed. Amazon Bedrock Guardrails receives your question before the AI provider and
        checks the reply before display. The provider receives approved questions, recent chat
        checked under the current policy, scores and heatmap details. Older messages remain visible
        but are excluded from new requests. PDF downloads include the images and are unencrypted.
        Keep them private. Leave out personal details. Your encrypted chat is deleted with its
        analysis.
      </p>
      <h3>Research use only</h3>
      <p>
        The model always selects one of six classes, even for an unrelated image. Its predictions
        and explanations cannot establish a diagnosis.
      </p>
    </dialog>
  )
}

function Auth({ themeToggle, onStart, openHelp, session, initial, recover }) {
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
        <div className="sign-header">
          <Brand />
          {themeToggle}
        </div>
        <div className="form-area">
          <form onSubmit={submit} className="entrance" key={register}>
            <h1>{register ? 'Create account' : 'Sign in'}</h1>
            <p>
              {register
                ? 'Set up your private ColonXAI workspace.'
                : 'Use your registered research account.'}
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
              <button type="button" className="link" onClick={register ? openHelp : recover}>
                {register ? 'Need help?' : 'Forgot password?'}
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
      <Plate />
    </main>
  )
}

function App() {
  const theme = useTheme()
  const themeToggle = <ThemeToggle {...theme} />
  const [session, setSession] = useState(null)
  const [recovery, setRecovery] = useState(null)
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
        <Workspace
          themeToggle={themeToggle}
          recover={() => setRecovery({ mode: 'view' })}
          {...{ session, leave, openHelp }}
          brand={<Brand />}
        />
      ) : (
        <Auth
          themeToggle={themeToggle}
          {...{ session, openHelp }}
          recover={() => setRecovery({ mode: 'reset' })}
          onStart={({ recovery_code, ...next }) => {
            if (recovery_code) setRecovery({ initialCode: recovery_code })
            setSession(next)
          }}
          initial={register}
        />
      )}
      {recovery && <Recovery {...recovery} close={() => setRecovery(null)} />}
      {help && <Help close={() => setHelp(false)} />}
    </>
  )
}

createRoot(document.getElementById('root')).render(<App />)
