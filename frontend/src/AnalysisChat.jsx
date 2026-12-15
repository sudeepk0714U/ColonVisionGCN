import React, { useEffect, useRef, useState } from 'react'
import { ArrowUp, ArrowUpRight, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react'
import { api } from './api'
import './chat.css'

const prompts = [
  'What do these scores mean?',
  'How should I read the heatmap?',
  'What are the limitations?',
]

export default function AnalysisChat({ result, session, disabled, children, visible }) {
  const [turns, setTurns] = useState(result.turns || [])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const log = useRef(null)
  const input = useRef(null)
  const provider = session.ai || result.chat_provider

  useEffect(() => {
    const el = log.current
    if (visible) el.scrollTop = turns.length || pending ? el.scrollHeight : 0
  }, [turns, pending, visible])

  async function send(event) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || pending || disabled) return
    setPending(question)
    setError('')
    const body = new FormData()
    body.set('provider', session.ai)
    body.set('guardrails', 'bedrock')
    body.set('question', question)
    body.set('turn_count', String(turns.length))
    try {
      const turn = await api('studies/' + result.id, body)
      setTurns((previous) => [...previous, turn])
      setDraft('')
    } catch (e) {
      setError(e.message)
    } finally {
      setPending('')
      if (input.current?.offsetParent) input.current.focus({ preventScroll: true })
    }
  }

  return (
    <section hidden={!visible} className="chat-panel" aria-label="Analysis conversation">
      <div className="row">
        <h2>
          <Sparkles /> {session.ai || turns.length ? 'Analysis chat' : 'Model explanation'}
        </h2>
        {provider && <span className="chat-provider">{provider}</span>}
      </div>
      <div
        ref={log}
        className="chat-log"
        role="log"
        aria-live="polite"
        aria-label="Conversation"
        tabIndex={0}
      >
        <div className="bubble">
          <strong>Local summary</strong>
          {children}
        </div>
        {result.explanation && (
          <div className="bubble">
            <strong>Saved {result.provider} explanation</strong>
            <p>{result.explanation}</p>
          </div>
        )}
        {turns.map(({ question, answer }, i) => (
          <React.Fragment key={i}>
            <div className="bubble mine">
              <strong>You</strong>
              <p>{question}</p>
            </div>
            <div className="bubble">
              <strong>{provider}</strong>
              <p>{answer}</p>
            </div>
          </React.Fragment>
        ))}
        {pending && (
          <>
            <div className="bubble mine">
              <strong>You</strong>
              <p>{pending}</p>
            </div>
            <div className="bubble typing" role="status">
              Checking your question and reply
              <i />
              <i />
              <i />
            </div>
          </>
        )}
        {session.ai && session.guardrails && !turns.length && !pending && (
          <div className="prompts">
            {prompts.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => {
                  setDraft(text)
                  setError('')
                  input.current.focus()
                }}
              >
                {text}
                <ArrowUpRight />
              </button>
            ))}
          </div>
        )}
      </div>
      {session.ai && session.guardrails ? (
        <>
          {error && <p role="alert">{error}</p>}
          <form className="composer" onSubmit={send}>
            <textarea
              ref={input}
              aria-label="Ask about this analysis"
              rows={2}
              maxLength={2000}
              readOnly={!!pending}
              value={pending ? '' : draft}
              placeholder={pending ? 'Waiting for a reply…' : 'Ask about this analysis…'}
              onChange={(e) => {
                setDraft(e.target.value)
                setError('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  e.currentTarget.form.requestSubmit()
                }
              }}
            />
            <button
              type="submit"
              aria-label="Send question"
              title="Send question"
              disabled={disabled || !!pending || !draft.trim()}
            >
              <ArrowUp />
            </button>
          </form>
          <div className="chat-privacy">
            <ShieldCheck />
            <span>
              <b>Amazon Bedrock Guardrails</b> checks questions and replies. {provider} receives
              approved questions, recent checked chat, scores and heatmap details. Images stay here.
              Avoid personal information. Accepted conversations are encrypted.
            </span>
          </div>
        </>
      ) : (
        <div className="chat-privacy">
          <LockKeyhole />
          {session.demo
            ? 'Sign in to chat about a saved analysis.'
            : session.ai
              ? 'Chat paused. Amazon Bedrock Guardrails needs configuration.'
              : 'AI chat is not configured on this server.'}
        </div>
      )}
    </section>
  )
}
