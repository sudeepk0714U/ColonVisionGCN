import React, { useState, useRef, useEffect } from 'react'
import { api } from './api'

export default function Recovery({ mode, initialCode, close }) {
  const ref = useRef()
  const [code, setCode] = useState(initialCode)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reset = mode === 'reset'
  useEffect(() => {
    ref.current.showModal()
  }, [])
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await api(
        reset ? 'auth/reset' : 'auth/recovery',
        new FormData(e.currentTarget),
      )
      setCode(result.recovery_code)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      className="recovery"
      ref={ref}
      aria-labelledby="recover-title"
      onCancel={(e) => {
        if (busy || code) e.preventDefault()
      }}
      onClose={close}
    >
      {code ? (
        <>
          <h2 id="recover-title">{reset ? 'Password changed' : 'Save your recovery code'}</h2>
          <p>
            {reset ? 'Sign in again with your new password. Your old code has expired. ' : ''}Store
            this code in a password manager. Anyone with your email and this code can reset your
            password.
          </p>
          <code>{code}</code>
          <button className="primary" onClick={close}>
            I’ve saved my code
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <h2 id="recover-title">{reset ? 'Reset password' : 'View recovery code'}</h2>
          {reset ? (
            <>
              <p>
                Use the code saved at signup or from your account menu. If you lost it, contact the
                administrator.
              </p>
              <label>
                Email address
                <span className="input">
                  <input type="email" name="email" required autoComplete="email" maxLength={254} />
                </span>
              </label>
              <label>
                Recovery code
                <span className="input">
                  <input
                    name="code"
                    required
                    autoComplete="off"
                    spellCheck="false"
                    maxLength={48}
                  />
                </span>
              </label>
            </>
          ) : (
            <p>Confirm your password before viewing your backup sign-in code.</p>
          )}
          <label>
            {reset ? 'New password' : 'Current password'}
            <span className="input">
              <input
                name="password"
                type="password"
                required
                autoComplete={reset ? 'new-password' : 'current-password'}
                maxLength={256}
              />
            </span>
          </label>
          {reset && (
            <label>
              Confirm password
              <span className="input">
                <input
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={256}
                />
              </span>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? 'Checking…' : reset ? 'Reset password' : 'Show code'}
          </button>
          <button type="button" disabled={busy} className="link" onClick={close}>
            Cancel
          </button>
        </form>
      )}
    </dialog>
  )
}
