import React, { useState, useRef, useEffect } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronRight,
  ChevronDown,
  MessageSquareText,
  CircleHelp,
  FileImage,
  History,
  Images,
  Layers3,
  LoaderCircle,
  LogOut,
  ScanLine,
  ShieldCheck,
  Download,
  KeyRound,
  Trash2,
  UploadCloud,
  X,
  Plus,
  ScanEye,
  CircleAlert,
} from 'lucide-react'
import { api } from './api'
import './workspace.css'
import ImageViewer from './ImageViewer'
import AnalysisChat from './AnalysisChat'

function useActive() {
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  return active
}

const percent = (value) =>
  value < 0.001 ? '<0.1%' : value > 0.999 ? '>99.9%' : (100 * value).toFixed(1) + '%'
const date = (value) =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const sampleUrl = (index) => '/api/samples/' + index

function NewStudy({ session, leave, onResult }) {
  const [selection, select] = useState(() =>
    session.demo ? { sample: 0, src: sampleUrl(0) } : null,
  )
  const [dragging, drag] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const picker = useRef()
  const active = useActive()
  const demo = session.demo
  useEffect(
    () => () => {
      if (selection?.file) URL.revokeObjectURL(selection.src)
    },
    [selection],
  )
  function pick(file) {
    if (!file || busy || demo) return
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 10485760) {
      setError('Choose a JPEG or PNG up to 10 MB.')
      select(null)
      return
    }
    setError('')
    select({ src: URL.createObjectURL(file), file })
  }
  async function run() {
    if (!selection) return
    setBusy(true)
    setError('')
    const data = new FormData()
    if (selection.file) data.set('image', selection.file)
    else data.set('sample', selection.sample)
    try {
      const analysis = await api('analyze', data)
      if (active.current) onResult(analysis)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  function clear() {
    select(null)
    setError('')
  }
  const openFile = () => picker.current.click()
  return (
    <div className="entrance">
      <div className="row page-title">
        <h1>New analysis</h1>
        {demo ? (
          <button className="outline" onClick={() => leave(true)}>
            Create account <ArrowRight />
          </button>
        ) : (
          <button className="outline" onClick={openFile} disabled={busy}>
            <UploadCloud />
            Upload image
          </button>
        )}
      </div>
      <input
        hidden
        ref={picker}
        type="file"
        accept="image/jpeg,image/png"
        onChange={(e) => {
          pick(e.target.files[0])
          e.target.value = ''
        }}
      />
      <div className="columns">
        <div className={'viewer-stack' + (dragging ? ' dragging' : '')}>
          <ImageViewer
            key={selection?.src || 'empty'}
            src={selection?.src}
            busy={busy}
            clear={demo ? null : clear}
            onDragOver={(e) => {
              e.preventDefault()
              if (!demo && !busy) drag(true)
            }}
            onDragLeave={() => drag(false)}
            onDrop={(e) => {
              e.preventDefault()
              drag(false)
              pick(e.dataTransfer.files[0])
            }}
          >
            <div className="empty-input">
              <div className="upload-icon">
                <UploadCloud />
              </div>
              <h3>{dragging ? 'Release to preview' : 'Drop an endoscopy image here'}</h3>
              <p>De-identified JPEG or PNG · Up to 10 MB</p>
              <button className="primary" onClick={openFile}>
                <FileImage />
                Browse files
              </button>
            </div>
          </ImageViewer>
        </div>
        <section className="panel setup">
          <div className="source-info">
            <small>Image source</small>
            <h2>
              {selection?.file
                ? 'Local upload'
                : selection
                  ? 'Sample ' + String(selection.sample + 1).padStart(2, '0')
                  : 'No image selected'}
            </h2>
            <p>
              {selection?.file
                ? 'Only upload de-identified images.'
                : demo
                  ? 'Choose a sample to preview it in the viewer.'
                  : 'Upload an image or select a sample below.'}
            </p>
          </div>
          <section className="filmstrip">
            <div className="row">
              <h2>
                <Images />
                Sample images
              </h2>
              <small>
                {selection?.sample != null
                  ? 'Sample 0' + (selection.sample + 1) + ' selected'
                  : 'Select to preview'}
              </small>
            </div>
            <div className="thumbs">
              {Array.from({ length: 6 }, (_, i) => (
                <button
                  disabled={busy}
                  key={i}
                  aria-pressed={selection?.sample === i}
                  aria-label={'Sample ' + (i + 1)}
                  onClick={() => {
                    select({ sample: i, src: sampleUrl(i) })
                    setError('')
                  }}
                >
                  <img src={sampleUrl(i)} alt="" />
                  <span>0{i + 1}</span>
                  {selection?.sample === i && <Check />}
                </button>
              ))}
            </div>
          </section>
          <div className="run-area">
            {!session.ready && (
              <p role="alert">The trained checkpoint is missing from this server.</p>
            )}
            {error && <p role="alert">{error}</p>}
            {busy && <p role="status">Loading the model can take a minute on the first run.</p>}
            <button
              disabled={busy || !selection || !session.ready}
              className="primary run"
              onClick={run}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  Analyzing image…
                </>
              ) : (
                <>
                  <ScanLine />
                  Run analysis <ArrowRight />
                </>
              )}
            </button>
            <p className="hint">
              <ShieldCheck />
              {demo ? 'Demo results are temporary.' : 'Saved to your encrypted history.'}
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}

function ExportSummary({ result }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function download() {
    setBusy(true)
    setFailed(false)
    try {
      const { summaryPdf } = await import('./summary')
      const blob = new Blob([await summaryPdf(result)], { type: 'application/pdf' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'ColonXAI-' + (result.id?.slice(0, 8) || 'demo') + '.pdf'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      className="outline export"
      onClick={download}
      disabled={busy}
      aria-label={failed ? 'PDF failed. Retry download' : 'Download PDF summary'}
      title="Includes images and scores. Keep this unencrypted PDF private."
    >
      {busy ? <LoaderCircle className="spin" /> : <Download />}
      {failed ? 'Retry PDF' : 'PDF'}
      <span> summary</span>
    </button>
  )
}

function Result({ session, result, update, reset, fromHistory, back }) {
  const legacy = !result.method
  const unstable = result.focus === 'Unstable under horizontal mirroring'
  const [chat, setChat] = useState(false)
  const [rerunning, setRerunning] = useState(false)
  const active = useActive()
  const [error, setError] = useState('')
  const [top, second] = result.scores
  async function rerun() {
    setRerunning(true)
    setError('')
    try {
      const bytes = Uint8Array.from(atob(result.original.split(',')[1]), (c) => c.charCodeAt(0))
      const body = new FormData()
      body.set('image', new Blob([bytes], { type: 'image/jpeg' }), 'preview.jpg')
      const fresh = await api('analyze', body)
      if (active.current) update(fresh)
    } catch (e) {
      setError(e.message)
    } finally {
      setRerunning(false)
    }
  }
  return (
    <div className="entrance">
      <div className="row page-title">
        <div className="result-title">
          {fromHistory && (
            <button className="back" aria-label="Back to history" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <h1>Results</h1>
          <span>{result.created ? date(result.created) : 'Unsaved demo'}</span>
        </div>
        <div className="actions">
          <ExportSummary result={result} />
          <button className="outline" onClick={reset}>
            <Plus />
            New analysis
          </button>
        </div>
      </div>
      <div className="columns results">
        <ImageViewer src={result.original} result={result} busy={rerunning} />
        <aside className="panel inspector">
          <div className="inspector-tabs">
            <button aria-pressed={!chat} onClick={() => setChat(false)}>
              <Layers3 />
              Results
            </button>
            <button aria-pressed={chat} onClick={() => setChat(true)}>
              <MessageSquareText />
              {session.ai || result.turns?.length ? 'Chat' : 'Summary'}
            </button>
          </div>
          <section className="scores" hidden={chat}>
            <div className="prediction">
              <small>Top prediction</small>
              <div className="row">
                <h2>{top[0]}</h2>
                <b>{percent(top[1])}</b>
              </div>
            </div>
            <div className="row score-title">
              <h3>Class scores</h3>
              <small>ViT-Small</small>
            </div>
            {result.scores.map(([label, prob]) => (
              <div className="score" key={label}>
                <div className="row">
                  <span>{label}</span>
                  <b>{percent(prob)}</b>
                </div>
                <div>
                  <i style={{ width: prob * 100 + '%' }} />
                </div>
              </div>
            ))}
            <div className="cam-summary">
              <h3>
                <ScanEye />
                {result.method || 'Grad-CAM++'}
              </h3>
              {!unstable && result.overlay && (
                <p>
                  Peak response <b>{result.focus.toLowerCase()}</b>. Warmer areas show model
                  influence. They do not outline a lesion.
                </p>
              )}
              {legacy ? (
                <div className="cam-note">
                  This saved heatmap uses the older method. Upload the original again for the
                  closest comparison, or save a new analysis using this compressed preview. Scores
                  may change.
                  <button className="link" disabled={rerunning} onClick={rerun}>
                    {rerunning ? 'Analyzing…' : 'Reanalyze saved preview'} <ArrowRight />
                  </button>
                </div>
              ) : !result.overlay ? (
                <div className="cam-note">
                  No distinct spatial signal. Only the original image is available.
                </div>
              ) : (
                unstable && (
                  <div className="cam-note">
                    The highlighted regions shifted when the image was mirrored. Treat this map as
                    unstable.
                  </div>
                )
              )}
              {result.mirror_correlation != null && (
                <details className="cam-details">
                  <summary>How consistent is this heatmap?</summary>
                  <p>
                    Mirror correlation <b>{result.mirror_correlation.toFixed(2)}</b> on a scale from
                    −1 to 1. We flip the image horizontally, explain the same class and flip the map
                    back. Values near 1 mean similar patterns. Below 0.5 we flag instability. This
                    check cannot confirm lesion location.
                  </p>
                  <p>
                    The map combines the final four transformer blocks. Its 14 × 14 grid is enlarged
                    to fit the image.
                  </p>
                </details>
              )}
            </div>
            <button className="open-chat outline" onClick={() => setChat(true)}>
              <MessageSquareText />
              {session.ai ? 'Ask about this analysis' : 'Read model summary'}
              <ArrowRight />
            </button>
            {error && <p role="alert">{error}</p>}
          </section>
          <AnalysisChat visible={chat} result={result} session={session} disabled={rerunning}>
            <p>
              The model ranked <b>{top[0]}</b> first ({percent(top[1])}), followed by{' '}
              <b>{second[0]}</b> ({percent(second[1])}).{' '}
              {unstable ? (
                'The mirror check did not support a consistent peak location.'
              ) : result.focus === 'No distinct peak' ? (
                'The heatmap has no distinct peak.'
              ) : (
                <>
                  The strongest {result.method || 'Grad-CAM++'} signal falls in the{' '}
                  <b>{result.focus.toLowerCase()}</b> of the image.
                </>
              )}{' '}
              {result.overlay && 'Warmer colors indicate stronger positive responses. '}The model
              can respond to borders or on-screen text. Heatmaps do not mark lesion boundaries.
            </p>
            <p>
              Scores are relative to the six available classes. The model will choose one even if
              the image is unrelated.
            </p>
          </AnalysisChat>
        </aside>
      </div>
    </div>
  )
}

function Archive({ open, reset }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(null)
  const active = useActive()
  const [pending, setPending] = useState(false)
  useEffect(() => {
    api('studies')
      .then((data) => setRows(data.studies))
      .catch((e) => setError(e.message))
  }, [])
  async function view(id) {
    setPending(true)
    try {
      const saved = await api('studies/' + id)
      if (active.current) open(saved)
    } catch (e) {
      setError(e.message)
      setPending(false)
    }
  }
  async function remove() {
    setPending(true)
    try {
      await api('studies/' + removing, null, 'DELETE')
      setRows(rows.filter((r) => r.id !== removing))
      setRemoving(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="entrance">
      <div className="page-title">
        <h1>Analysis history</h1>
        <p>Open a saved result to review its image, heatmap and scores.</p>
      </div>
      <section className="panel archive">
        {error && <p role="alert">{error}</p>}
        {!rows && !error && <LoaderCircle className="spin" />}
        {rows?.length === 0 && (
          <div className="empty">
            <span className="tile">
              <History />
            </span>
            <h2>No saved analyses yet</h2>
            <button onClick={reset} className="primary">
              Start analysis <ArrowRight />
            </button>
          </div>
        )}
        {rows?.map((row) => (
          <div key={row.id} className="row">
            {removing === row.id ? (
              <>
                <strong>Delete this image and its results permanently?</strong>
                <button disabled={pending} onClick={() => setRemoving(null)}>
                  Cancel
                </button>
                <button disabled={pending} className="danger" onClick={remove}>
                  Delete
                </button>
              </>
            ) : (
              <>
                <button disabled={pending} className="record" onClick={() => view(row.id)}>
                  <ScanLine />
                  <span>
                    {row.scores[0][0]}
                    <small>{date(row.created)}</small>
                  </span>
                  <b>{percent(row.scores[0][1])}</b>
                  <ChevronRight />
                </button>
                <button
                  disabled={pending}
                  aria-label="Delete analysis"
                  onClick={() => setRemoving(row.id)}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}

export default function Workspace({ themeToggle, recover, session, leave, openHelp, brand }) {
  const [page, setPage] = useState('new')
  const [result, setResult] = useState(null)
  const [menu, setMenu] = useState(false)
  const [error, setError] = useState('')
  function go(to, data = null) {
    setMenu(false)
    setResult(data)
    setPage(to)
    window.scrollTo(0, 0)
  }
  const reset = () => go('new')
  const history = () => go('history')
  const fromHistory = page === 'saved'
  const demo = session.demo
  useEffect(() => {
    // Don't keep displaying another session's studies after switching tabs.
    async function checkSession() {
      try {
        const next = await api('session')
        if (next.email !== session.email) window.location.reload()
      } catch {
        setError('Could not verify your session. Refresh to reconnect.')
      }
    }
    window.addEventListener('focus', checkSession)
    return () => window.removeEventListener('focus', checkSession)
  }, [session.email])
  return (
    <div className="workspace">
      <header>
        <div className="wrap">
          {brand}
          <nav>
            <button aria-pressed={page === 'new' || page === 'result'} onClick={reset}>
              <ScanLine />
              Workspace
            </button>
            {!demo && (
              <button aria-pressed={page === 'history' || fromHistory} onClick={history}>
                <History />
                History
              </button>
            )}
          </nav>
          <span className={'status' + (session.ready ? '' : ' offline')}>
            <i />
            {session.ready ? 'Model ready' : 'Model offline'}
          </span>
          {themeToggle}
          <button aria-label="Help" onClick={openHelp}>
            <CircleHelp />
          </button>
          {demo ? (
            <>
              <span className="badge">Demo mode</span>
              <button className="link" onClick={() => leave()}>
                Sign in <ArrowRight />
              </button>
            </>
          ) : (
            <div
              className="account"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false)
              }}
            >
              <button aria-expanded={menu} aria-label="Account" onClick={() => setMenu(!menu)}>
                <span>{session.email.slice(0, 2).toUpperCase()}</span>
                <ChevronDown />
              </button>
              {menu && (
                <div className="panel">
                  <strong>{session.email}</strong>
                  <button
                    onClick={() => {
                      setMenu(false)
                      recover()
                    }}
                  >
                    <KeyRound /> Recovery code
                  </button>
                  <button onClick={() => leave().catch((e) => setError(e.message))}>
                    <LogOut />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      <main className="wrap">
        {error && <p role="alert">{error}</p>}
        {page === 'new' ? (
          <NewStudy {...{ session, leave }} onResult={(data) => go('result', data)} />
        ) : page === 'history' ? (
          <Archive open={(data) => go('saved', data)} reset={reset} />
        ) : (
          <Result
            key={result.id}
            {...{ session, result, reset, fromHistory }}
            update={setResult}
            back={history}
          />
        )}
        <footer>
          <span>
            <CircleAlert size={14} />
            Research use only · Requires expert review
          </span>
          <span>
            <ShieldCheck size={14} />
            {demo ? 'Temporary session' : 'AES-256 encrypted'}
          </span>
        </footer>
      </main>
    </div>
  )
}
