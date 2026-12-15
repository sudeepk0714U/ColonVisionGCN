import React, { useEffect, useRef, useState } from 'react'
import {
  Expand,
  Shrink,
  Minus,
  Plus,
  Scan,
  ScanEye,
  X,
  Hand,
  Layers,
  Image as ImageIcon,
} from 'lucide-react'

const initial = { zoom: 1, x: 0, y: 0 }
const clamp = (value, min, max) => Math.max(min, Math.min(value, max))

function IconButton({ label, children, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}

export default function ImageViewer({ src, result, busy, clear, children, ...drop }) {
  const [view, setView] = useState(initial)
  const [size, setSize] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const [heat, setHeat] = useState(
    Boolean(result?.overlay) && result.focus !== 'Unstable under horizontal mirroring',
  )
  const [opacity, setOpacity] = useState(100)
  const [failed, setFailed] = useState(false)
  const stage = useRef(null)
  const drag = useRef(null)
  const modal = useRef(null)
  const { zoom, x, y } = view
  const ready = Boolean(src && size && !failed)

  useEffect(() => {
    const node = stage.current
    const observer = new ResizeObserver(() => {
      drag.current = null
      setView(initial)
    })
    observer.observe(node)
    if (expanded) modal.current.showModal()
    return () => observer.disconnect()
  }, [expanded])

  function move(nextZoom, dx, dy) {
    if (!ready) return
    const { clientWidth: w, clientHeight: h } = stage.current
    const fit = Math.min(w / size.w, h / size.h)
    const maxX = Math.max(0, (size.w * fit * nextZoom - w) / 2)
    const maxY = Math.max(0, (size.h * fit * nextZoom - h) / 2)
    setView({ zoom: nextZoom, x: clamp(dx, -maxX, maxX), y: clamp(dy, -maxY, maxY) })
  }
  function scale(step) {
    const next = clamp(zoom + step, 1, 5)
    move(next, (x * next) / zoom, (y * next) / zoom)
  }
  function key(event) {
    const actions = {
      '+': () => scale(0.25),
      '=': () => scale(0.25),
      '-': () => scale(-0.25),
      0: () => setView(initial),
      ArrowLeft: () => move(zoom, x + 32, y),
      ArrowRight: () => move(zoom, x - 32, y),
      ArrowUp: () => move(zoom, x, y + 32),
      ArrowDown: () => move(zoom, x, y - 32),
    }
    if (!event.ctrlKey && !event.metaKey && ready && Object.hasOwn(actions, event.key)) {
      event.preventDefault()
      actions[event.key]()
    }
  }

  const viewer = (
    <section className="viewer">
      <div className="toolbar">
        {result ? (
          <div className="toggle">
            <button aria-pressed={!heat} onClick={() => setHeat(false)}>
              <ImageIcon />
              Original
            </button>
            <button aria-pressed={heat} disabled={!result.overlay} onClick={() => setHeat(true)}>
              <Layers />
              {result.method ? 'Grad-CAM' : 'Grad-CAM++'}
            </button>
          </div>
        ) : (
          <h2>
            <ScanEye />
            Image viewer
          </h2>
        )}
        <div className="tools">
          <IconButton label="Zoom out" disabled={!ready || zoom === 1} onClick={() => scale(-0.25)}>
            <Minus />
          </IconButton>
          <button
            className="magnification"
            title="Reset zoom relative to fit"
            disabled={!ready}
            onClick={() => setView(initial)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label="Zoom in" disabled={!ready || zoom === 5} onClick={() => scale(0.25)}>
            <Plus />
          </IconButton>
          <span />
          <IconButton label="Fit image" disabled={!ready} onClick={() => setView(initial)}>
            <Scan />
          </IconButton>
          <IconButton
            disabled={!src}
            label={expanded ? 'Exit full screen' : 'Full screen'}
            onClick={() => (expanded ? modal.current.close() : setExpanded(true))}
          >
            {expanded ? <Shrink /> : <Expand />}
          </IconButton>
          {clear && src && !expanded && (
            <IconButton label="Remove image" disabled={busy} onClick={clear}>
              <X />
            </IconButton>
          )}
        </div>
      </div>
      <div
        ref={stage}
        className={'stage' + (src ? ' loaded' : '') + (zoom > 1 ? ' moveable' : '')}
        {...drop}
        tabIndex={ready ? 0 : undefined}
        onKeyDown={key}
        aria-label={
          ready
            ? 'Image viewport. Plus or minus to zoom, arrow keys to pan, zero to reset.'
            : undefined
        }
        onDoubleClick={() => ready && (zoom === 1 ? scale(1) : setView(initial))}
        onPointerDown={(e) => {
          if (zoom <= 1 || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { dx: e.clientX - x, dy: e.clientY - y, id: e.pointerId }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (d?.id === e.pointerId) move(zoom, e.clientX - d.dx, e.clientY - d.dy)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        {src ? (
          <>
            <div
              className="plane"
              style={{ transform: 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')' }}
            >
              <img
                draggable={false}
                alt="Endoscopy image"
                src={src}
                onLoad={(e) => setSize({ w: e.target.naturalWidth, h: e.target.naturalHeight })}
                onError={() => setFailed(true)}
              />
              {result?.overlay && (
                <img
                  draggable={false}
                  alt="Heatmap overlay"
                  src={result.overlay}
                  style={{ opacity: heat ? opacity / 100 : 0 }}
                />
              )}
            </div>
            {failed && <p role="alert">Unable to preview this image. Choose another file.</p>}
            {busy && <div className="beam" />}
          </>
        ) : (
          children
        )}
        <div className="corners" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      {src && (
        <div className="viewer-info">
          {heat ? (
            <>
              <div className="legend">
                Low <i /> High
              </div>
              <label>
                Overlay{' '}
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                />
                <output>{opacity}%</output>
              </label>
            </>
          ) : (
            <>
              <span>{size ? size.w + ' × ' + size.h + ' px' : 'Preview'}</span>
              <span>
                <Hand />
                {zoom > 1 ? 'Drag to pan' : 'Double-click to zoom'}
              </span>
            </>
          )}
        </div>
      )}
    </section>
  )
  return expanded ? (
    <dialog
      className="expanded"
      ref={modal}
      onClose={() => setExpanded(false)}
      aria-label="Full screen image viewer"
    >
      {viewer}
    </dialog>
  ) : (
    viewer
  )
}
