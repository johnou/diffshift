import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { useVirtualizer, defaultRangeExtractor } from '@tanstack/react-virtual'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Ellipsis,
  FileText,
  MessageSquare,
  MessageSquarePlus,
  Pause,
  Play,
  Plus,
  Minus,
  Sparkles,
  TriangleAlert,
  UnfoldVertical,
  ChevronsUpDown,
  Download,
  ExternalLink,
} from 'lucide-react'
import {
  raster,
  align,
  type Change,
  type Line,
  type Discussion,
  type Finding,
  type Target,
  type Pair,
} from './model'
import { multipliers, pace, type Pace } from './pace'
import { CheckBox, FileIcon, IconButton, Pop, Stats, Toggle } from './ui'
import { Highlight } from './highlight'

export type Settings = {
  split: boolean
  wrap: boolean
  space: boolean
  font: number
  light: boolean
  adaptive: boolean
  speed: number
  generated: boolean
  one: boolean
  showNotes: boolean
  patterns: string
}
export const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
type Row = Pair & {
  type: 'file' | 'code' | 'hunk' | 'empty' | 'gap'
  file: Change
  label?: string
  key: string
}
function build(files: Change[], collapsed: Set<string>, split: boolean, ignore: boolean) {
  const rows: Row[] = [],
    starts = new Map<string, number>()
  let length = 0
  for (const file of files) {
    const key = file.id
    starts.set(key, rows.length)
    rows.push({ file, key, type: 'file' })
    if (!collapsed.has(key)) {
      if (!file.hunks.length) rows.push({ file, key: key + 'empty', type: 'empty' })
      for (const hunk of file.hunks) {
        rows.push({ file, key: key + 'h' + rows.length, type: 'hunk', label: hunk.label })
        for (const pair of align(hunk.lines, split, ignore)) {
          length = Math.max(length, pair.left?.text.length || 0, pair.right?.text.length || 0)
          const line = pair.right || pair.left!
          rows.push({
            file,
            key:
              key + 'r' + (line.next ? 'n' + line.next : line.old ? 'o' + line.old : 'm' + rows.length),
            type: 'code',
            ...pair,
          })
        }
      }
    }
    rows.push({ file, key: key + 'gap', type: 'gap' })
  }
  return { rows, starts, length }
}
export function download(raw: string, name: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export type Jump = { id: string; next?: number; old?: number }
type Props = {
  files: Change[]
  viewed: Set<string>
  mark: (f: Change) => void
  complete: (files: Change[], next?: Change) => void
  active: (f: Change) => void
  jump: Jump | null
  collapsed: Set<string>
  fold: (f: Change) => void
  full: Set<string>
  expand: (f: Change) => void
  canExpand: boolean
  settings: Settings
  set: (s: Partial<Settings>) => void
  playing: boolean
  play: (v: boolean) => void
  comment: (target: Target) => void
  findings: Finding[]
  inspect: (f: Finding) => void
  discussions: Discussion[]
  discuss: (d: Discussion) => void
  toast: (s: string) => void
  gitURL?: (f: Change) => string
  clear: () => void
  search: string
}
export function Viewer({
  files,
  viewed,
  mark,
  complete,
  active,
  jump,
  collapsed,
  fold,
  full,
  expand,
  canExpand,
  settings,
  set,
  playing,
  play,
  comment,
  findings,
  inspect,
  discussions,
  discuss,
  toast,
  gitURL,
  clear,
  search,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const { split, wrap, space, font, adaptive, speed, showNotes } = settings
  const { rows, starts, length } = useMemo(
    () => build(files, collapsed, split, space),
    [files, collapsed, split, space],
  )
  const [reading, setReading] = useState<Pace>('Logic')
  const [copied, setCopied] = useState('')
  const [focused, setFocused] = useState('')
  const height = font + 11
  const [viewportHeight, setViewportHeight] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setViewportHeight(entry.contentRect.height))
    observer.observe(scroller.current!)
    return () => observer.disconnect()
  }, [])
  const finalRows = rows.length - (starts.get(files.at(-1)?.id ?? '') ?? 0)
  const paddingEnd =
    files.length > 1 ? Math.max(100, viewportHeight - 60 - Math.max(0, finalRows - 2) * height) : 100
  const v = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: (index) =>
      ({ file: 49, empty: 72, hunk: 32, code: height, gap: 18 })[rows[index].type],
    getItemKey: useCallback((index: number) => rows[index].key, [rows]),
    overscan: 12,
    paddingEnd,
    rangeExtractor: (range) => {
      const first = starts.get(rows[range.startIndex].file.id)!
      const visible = defaultRangeExtractor(range)
      return first < visible[0] ? [first, ...visible] : visible
    },
  })
  const currentIndex = v.range?.startIndex ?? 0
  const current = rows[currentIndex]?.file
  const sticky = current && starts.get(current.id)
  useEffect(() => {
    if (current) active(current)
  }, [current, active])
  // Keep the line under the reader's eyes in place when a layout change
  // changes the number or height of rows above it.
  const anchor = useRef<{ key: string; top: boolean } | undefined>(undefined)
  useLayoutEffect(() => {
    v.measure()
    if (anchor.current) {
      const { key, top } = anchor.current
      const index = rows.findIndex((r) => r.key === key)
      if (index >= 0) v.scrollToIndex(index, { align: top ? 'start' : 'center' })
    }
  }, [v, wrap, split, space, font])
  useLayoutEffect(() => {
    const el = scroller.current!
    const top = el.scrollTop === 0
    const at = v.getVirtualItemForOffset(el.scrollTop + (top ? 0 : el.clientHeight / 2))
    anchor.current = at ? { key: focused || String(at.key), top } : undefined
  })
  const lastJump = useRef<Jump | null>(null)
  useLayoutEffect(() => {
    if (!jump || lastJump.current === jump) return
    const index = starts.get(jump.id)
    if (index === undefined) return
    lastJump.current = jump
    scroller.current!.scrollLeft = 0
    if (jump.next || jump.old) {
      const target = rows.findIndex(
        (r) =>
          r.file.id === jump.id &&
          [r.left, r.right].some((l) => l && (jump.next ? l.next === jump.next : l.old === jump.old)),
      )
      if (target >= 0) {
        setFocused(rows[target].key)
        v.scrollToIndex(target, { align: 'center' })
        return
      }
    }
    setFocused('')
    v.scrollToIndex(index, { align: 'start' })
  }, [jump, starts, rows, v])
  useEffect(() => {
    if (!focused) return
    const timer = setTimeout(() => setFocused(''), 2800)
    return () => clearTimeout(timer)
  }, [focused])
  const flags = useMemo(() => new Map(findings.map((f) => [f.file + ':' + f.line, f])), [findings])
  const notes = useMemo(
    () =>
      new Map(
        discussions
          .filter((d) => d.path && !d.resolved)
          .map((d) => [d.path + ':' + (d.next ? 'n' + d.next : 'o' + d.old), d]),
      ),
    [discussions],
  )
  useEffect(() => {
    const el = scroller.current
    if (!el || !playing) return
    let frame = 0,
      last = performance.now(),
      fraction = 0
    const stop = () => play(false)
    function fileAt(offset: number) {
      const item = v.getVirtualItemForOffset(offset)
      return item && rows[item.index]?.file
    }
    function tick(now: number) {
      if (!el) return
      const elapsed = Math.min(70, now - last)
      last = now
      // Start on the first code line before settling into the upper third
      // of the viewport, so a short import block still affects the pace.
      const readAt = Math.min(el.clientHeight * 0.38, 83 + el.scrollTop * 0.5)
      const row = rows[v.getVirtualItemForOffset(el.scrollTop + readAt)?.index ?? 0]
      if (!row) {
        stop()
        return
      }
      const l = row.right || row.left
      let category: Pace = l
        ? flags.has(row.file.id + ':' + l.next)
          ? 'Finding'
          : pace(l.text, l.kind === 'same')
        : 'Logic'
      if (row.left && row.right && row.left !== row.right) {
        const left = pace(row.left.text)
        if (multipliers[left] < multipliers[category]) category = left
      }
      setReading(category)
      fraction += elapsed * 0.047 * speed * (adaptive ? multipliers[category] : 1)
      const top = el.scrollTop
      const bottom = el.scrollHeight - el.clientHeight
      if (fraction >= 1 || top >= bottom - 1) {
        // Compare only the movement made by this frame. A manual jump or layout
        // change between frames must never count the intervening files.
        const before = fileAt(top)
        el.scrollTop = top + Math.floor(fraction)
        fraction %= 1
        const finished = el.scrollTop >= bottom - 1
        const next = finished ? undefined : fileAt(el.scrollTop)
        if (before && (finished || (next && next !== before))) {
          // Several short files can fit in the last viewport.
          const passed = finished ? files.slice(files.indexOf(before)) : [before]
          const read = passed.filter((f) => !collapsed.has(f.id) && f.hunks.length && !f.notice)
          if (read.length) complete(read, next)
        }
        if (finished) {
          stop()
          return
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    el.addEventListener('wheel', stop)
    el.addEventListener('touchstart', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('wheel', stop)
      el.removeEventListener('touchstart', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [v, rows, files, collapsed, flags, playing, speed, adaptive, play, complete])
  function cell(file: Change, line?: Line, other?: string, right = false) {
    if (!line) return <div className="cell blank" />
    const target = { file, line }
    const flag = flags.get(file.id + ':' + line.next)
    const thread =
      showNotes && notes.get(file.path + ':' + (line.next ? 'n' + line.next : 'o' + line.old))
    return (
      <div className={'cell ' + line.kind}>
        <div
          className="numbers"
          onClick={() => {
            if (line.kind !== 'meta') comment(target)
          }}
        >
          {(!split || !right) && <span>{line.old}</span>}
          {(!split || right) && <span>{line.next}</span>}
          {line.kind !== 'meta' && (
            <button
              className="add-comment"
              title="Add line comment"
              aria-label={'Comment on ' + file.path + ' line ' + (line.next || line.old)}
            >
              <Plus />
            </button>
          )}
        </div>
        <span className="sign">{line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ''}</span>
        <code>
          <Highlight text={line.text} path={file.path} other={other} />
        </code>
        {flag && (
          <IconButton title={flag.title} className="flag yellow" onClick={() => inspect(flag)}>
            <TriangleAlert />
          </IconButton>
        )}
        {thread && (
          <IconButton title="View discussion" className="flag violet" onClick={() => discuss(thread)}>
            <MessageSquare />
          </IconButton>
        )}
      </div>
    )
  }
  function header(file: Change) {
    const folded = collapsed.has(file.id)
    const checked = viewed.has(file.id)
    const path = file.path,
      slash = path.lastIndexOf('/') + 1
    const isFull = full.has(file.id)
    const activeThreads = discussions.filter((t) => t.path === file.path && !t.resolved)
    return (
      <div className={'file-head ' + (folded ? 'folded' : '')}>
        <IconButton title={(folded ? 'Expand ' : 'Collapse ') + path} onClick={() => fold(file)}>
          {folded ? <ChevronRight /> : <ChevronDown />}
        </IconButton>
        <FileIcon path={path} />
        <div className="path" title={path}>
          <span>
            {file.status === 'Renamed' ? file.before + ' → ' : ''}
            {path.slice(0, slash)}
          </span>
          <b>{path.slice(slash)}</b>
        </div>
        <IconButton
          title="Copy file path"
          className="copy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(path)
              setCopied(file.id)
              setTimeout(() => setCopied(''), 1500)
            } catch {
              toast('Clipboard unavailable')
            }
          }}
        >
          {copied === file.id ? <Check /> : <Copy />}
        </IconButton>
        {file.status !== 'Modified' && (
          <small className={'file-badge ' + file.status}>{file.status}</small>
        )}
        {file.generated && <small>Generated</small>}
        {file.mode && <small>{file.mode}</small>}
        <span className="spacer" />
        {showNotes && activeThreads.length > 0 && (
          <button
            className="thread-count"
            title="File discussions"
            onClick={() => discuss(activeThreads[0])}
          >
            <MessageSquare />
            {activeThreads.length}
          </button>
        )}
        <Stats {...file} />
        <i className="sep" />
        <button
          role="checkbox"
          className="viewed"
          aria-label={'Viewed ' + path}
          aria-checked={checked}
          onClick={() => mark(file)}
        >
          <CheckBox checked={checked} />
          <span>Viewed</span>
        </button>
        <Pop label={'File actions for ' + path} trigger={<Ellipsis />} onOpen={() => play(false)}>
          {(close) => (
            <>
              <button
                onClick={() => {
                  close()
                  comment({ file })
                }}
              >
                <MessageSquarePlus />
                Comment on file
              </button>
              {canExpand && (
                <button
                  onClick={() => {
                    close()
                    expand(file)
                  }}
                >
                  <FileText />
                  {raster(file) ? 'Compare images' : isFull ? 'Show changes only' : 'Show full file'}
                </button>
              )}
              <button
                onClick={() => {
                  close()
                  download(file.raw, path.slice(slash) + '.diff')
                }}
              >
                <Download />
                Download file diff
              </button>
              {gitURL && (
                <a href={gitURL(file)} target="_blank" rel="noreferrer">
                  <ExternalLink />
                  View file in GitLab
                </a>
              )}
            </>
          )}
        </Pop>
      </div>
    )
  }
  const pos = speeds.indexOf(speed)
  const style = {
    '--line': height + 'px',
    '--font': font + 'px',
    '--width': wrap || split ? '100%' : Math.min(30000, length * font * 0.61 + 170) + 'px',
  } as CSSProperties
  return (
    <div className="viewport" style={style}>
      <div
        ref={scroller}
        className={'scroll ' + (split ? 'split ' : '') + (wrap || split ? 'wrap' : '')}
        aria-label="Changes"
      >
        {!files.length ? (
          <div className="no-files">
            <ListEmpty />
            <strong>No files to show</strong>
            <button className="outlined" onClick={clear}>
              Clear filters
            </button>
          </div>
        ) : (
          <div className="document" style={{ height: v.getTotalSize() }}>
            {v.getVirtualItems().map((item) => {
              const row = rows[item.index],
                file = row.file
              const stuck = item.index === sticky
              const hit =
                row.type === 'code' &&
                search &&
                [row.left, row.right].some((l) => l?.text.toLowerCase().includes(search.toLowerCase()))
              return (
                <div
                  data-index={item.index}
                  ref={v.measureElement}
                  key={item.key}
                  className={[
                    'row',
                    row.type,
                    stuck ? 'sticky' : '',
                    focused === row.key ? 'focused' : '',
                    hit ? 'hit' : '',
                  ].join(' ')}
                  style={stuck ? undefined : { top: item.start }}
                >
                  {row.type === 'file' ? (
                    header(file)
                  ) : row.type === 'empty' ? (
                    <div className="file-empty">
                      {file.notice}
                      {canExpand && !file.hunks.length && (
                        <button onClick={() => expand(file)}>
                          {raster(file) ? 'Compare images' : 'Load full comparison'}
                        </button>
                      )}
                    </div>
                  ) : row.type === 'hunk' ? (
                    <div className="hunk-bar">
                      {canExpand ? (
                        <IconButton
                          title={full.has(file.id) ? 'Show changes only' : 'Expand file context'}
                          onClick={() => expand(file)}
                        >
                          <UnfoldVertical />
                        </IconButton>
                      ) : (
                        <span>
                          <ChevronsUpDown />
                        </span>
                      )}
                      <code>{row.label}</code>
                    </div>
                  ) : row.type === 'code' ? (
                    <>
                      {cell(file, row.left, row.other ?? row.right?.text)}
                      {split && cell(file, row.right, row.left?.text, true)}
                    </>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </div>
      {!!files.length && (
        <div className="player" aria-label="Auto-scroll controls">
          <button
            className="start"
            title={playing ? 'Pause (Space)' : 'Start auto-scroll (Space)'}
            aria-label={playing ? 'Pause auto-scroll' : 'Start auto-scroll'}
            onClick={() => {
              const el = scroller.current!
              if (!playing && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) el.scrollTop = 0
              play(!playing)
            }}
          >
            <span>{playing ? <Pause /> : <Play />}</span>
            <b>{playing ? 'Pause' : 'Auto-scroll'}</b>
          </button>
          <div className="rate">
            <IconButton title="Slower" disabled={!pos} onClick={() => set({ speed: speeds[pos - 1] })}>
              <Minus />
            </IconButton>
            <Pop className="speed" buttonClass="speed-value" label="Scroll speed" trigger={speed + '×'}>
              {(close) => (
                <>
                  {speeds.map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        set({ speed: s })
                        close()
                      }}
                    >
                      {s}× {s === speed && <Check />}
                    </button>
                  ))}
                </>
              )}
            </Pop>
            <IconButton
              title="Faster"
              disabled={pos === speeds.length - 1}
              onClick={() => set({ speed: speeds[pos + 1] })}
            >
              <Plus />
            </IconButton>
          </div>
          <i className="sep" />
          <div
            className="adaptive"
            title="Speeds up for imports and simple declarations. Slows down for complex logic and findings."
          >
            <Sparkles className={adaptive ? 'violet' : ''} />
            <span>Adaptive</span>
            <Toggle
              label="Adaptive scrolling"
              value={adaptive}
              change={(adaptive) => set({ adaptive })}
            />
          </div>
          {playing && adaptive && (
            <div className="pace">
              {reading} · {Number((speed * multipliers[reading]).toFixed(2))}×
            </div>
          )}
        </div>
      )}
    </div>
  )
}
function ListEmpty() {
  return <FileText size={32} />
}
