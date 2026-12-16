import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import type { Change, Discussion, ImagePoint, Refs, Review, Revision, Target } from './model'
import type { Client } from './gitlab'
import { Modal } from './ui'
import { message } from './dialogs'

export function RangeDialog({
  review,
  close,
  choose,
}: {
  review: Review
  close: () => void
  choose: (revision: Revision) => void
}) {
  const refs = review.refs!
  const options = [
    { sha: refs.base_sha, label: 'Merge base' },
    { sha: refs.head_sha, label: 'Latest changes' },
    ...review.revisions.map((rev) => ({ sha: rev.sha || rev.id, label: rev.title })),
  ]
  const [from, start] = useState(options[2]?.sha || refs.base_sha)
  const [to, end] = useState(refs.head_sha)
  const choices = options.map(({ sha, label }, i) => (
    <option key={i} value={sha}>
      {sha.slice(0, 8)} · {label}
    </option>
  ))
  return (
    <Modal title="Compare revisions" close={close}>
      <p className="help">
        Choose two snapshots of this merge request to see what changed between them.
      </p>
      <label>
        From
        <select value={from} onChange={(e) => start(e.target.value)}>
          {choices}
        </select>
      </label>
      <label>
        To
        <select value={to} onChange={(e) => end(e.target.value)}>
          {choices}
        </select>
      </label>
      <div className="actions">
        <span className="spacer" />
        <button
          className="primary"
          disabled={from === to}
          onClick={() => {
            close()
            choose({
              kind: 'Range',
              id: from + to,
              from,
              sha: to,
              title: from.slice(0, 8) + ' → ' + to.slice(0, 8),
            })
          }}
        >
          Compare
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}

export function Images({
  api,
  file,
  refs,
  close,
  comment,
  threads,
  openThread,
}: {
  api: Client
  file: Change
  refs: Refs
  close: () => void
  comment?: (target: Target) => void
  threads: Discussion[]
  openThread: (d: Discussion) => void
}) {
  const [src, show] = useState<(string | null)[]>([])
  const [error, fail] = useState('')
  const [point, pick] = useState<ImagePoint>()
  useEffect(() => {
    const controller = new AbortController()
    const urls: string[] = []
    api
      .images(file, refs, controller.signal)
      .then((images) => {
        if (!controller.signal.aborted)
          show(
            images.map((blob) => {
              if (!blob) return null
              const url = URL.createObjectURL(blob)
              urls.push(url)
              return url
            }),
          )
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(message(e))
      })
    return () => {
      controller.abort()
      urls.forEach((s) => URL.revokeObjectURL(s))
    }
  }, [api, file, refs])
  function coordinates(p: ImagePoint) {
    return { left: (p.x * 100) / p.width + '%', top: (p.y * 100) / p.height + '%' }
  }
  return (
    <Modal title="Image comparison" close={close} wide>
      <p className="location">{file.path}</p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !src.length ? (
        <p>Loading images…</p>
      ) : (
        <div className="images">
          {src.map(
            (url, i) =>
              url && (
                <div key={i}>
                  <h3>{i ? 'After' : 'Before'}</h3>
                  <div className="picture">
                    <img
                      alt={i ? 'New image' : 'Original image'}
                      src={url}
                      onError={() => fail('The browser could not decode this image.')}
                      style={{ cursor: comment && i ? 'crosshair' : 'default' }}
                      onClick={(e) => {
                        if (!comment || !i) return
                        const el = e.currentTarget,
                          rect = el.getBoundingClientRect()
                        const width = el.naturalWidth,
                          height = el.naturalHeight
                        pick({
                          width,
                          height,
                          x: Math.floor((width * (e.clientX - rect.left)) / rect.width),
                          y: Math.floor((height * (e.clientY - rect.top)) / rect.height),
                        })
                      }}
                    />
                    {i === 1 && point && <i className="pin" style={coordinates(point)} />}
                    {i === 1 &&
                      threads
                        .filter((d) => d.path === file.path && d.point && !d.resolved)
                        .map((d) => (
                          <button
                            key={d.id}
                            title={d.notes[0].body}
                            className="pin"
                            style={coordinates(d.point!)}
                            onClick={() => openThread(d)}
                          />
                        ))}
                  </div>
                </div>
              ),
          )}
        </div>
      )}
      {!error && comment && src[1] && (
        <div className="actions">
          <span className="help">Select a point on the new image to comment.</span>
          <span className="spacer" />
          <button disabled={!point} className="primary" onClick={() => comment({ file, point })}>
            Comment
          </button>
        </div>
      )}
    </Modal>
  )
}
