import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Columns2,
  Download,
  ExternalLink,
  FileDiff,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  History,
  Keyboard,
  MessageSquare,
  Moon,
  PanelLeftOpen,
  RefreshCw,
  Rows2,
  ScanLine,
  Search,
  Settings as Gear,
  SlidersHorizontal,
  Sun,
  X,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react'
import { example, exampleCommits } from './example'
import { Images, RangeDialog } from './comparisons'
import {
  raster,
  exclusionFilter,
  fromSources,
  localReview,
  totals,
  type Change,
  type Discussion,
  type Finding,
  type Refs,
  type Revision,
  type Target,
} from './model'
import { GitlabMark, IconButton, Modal, Pop, Sidebar, Stats } from './ui'
import {
  BasicOptions,
  Compose,
  Filters,
  Findings,
  message,
  OpenDialog,
  Preferences,
  ReviewDialog,
  Shortcuts,
  Threads,
  type Draft,
  type Prompt,
  type Session,
} from './dialogs'
import { Viewer, download, speeds, type Jump, type Settings } from './Viewer'
import './style.css'

const defaults: Settings = {
  split: false,
  wrap: true,
  space: false,
  font: 13,
  adaptive: true,
  speed: 1,
  light: false,
  generated: false,
  patterns: '',
  one: false,
  showNotes: true,
}
// Keep the original storage namespace so existing installs retain preferences and viewed files.
const storagePrefix = 'differ:'
function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(storagePrefix + key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
function saveLocal(key: string, data: unknown) {
  try {
    localStorage.setItem(storagePrefix + key, JSON.stringify(data))
  } catch {
    /* Private browsing can disable storage. */
  }
}
function toggleId(current: Set<string>, id: string) {
  const next = new Set(current)
  if (!next.delete(id)) next.add(id)
  return next
}
function mobile() {
  return window.matchMedia('(max-width: 820px)').matches
}
type Dialog =
  | 'open'
  | 'settings'
  | 'keys'
  | 'filters'
  | 'analysis'
  | 'threads'
  | 'comment'
  | 'review'
  | 'info'
  | 'images'
  | 'range'
  | 'resetProgress'
  | null

function App() {
  const [session, load] = useState<Session>(() => ({ review: example() }))
  const [sequence, reset] = useState(0)
  const [settings, save] = useState<Settings>(() => ({ ...defaults, ...readLocal('settings', {}) }))
  const [install, prompt] = useState<Prompt>()
  const [toast, notify] = useState('')
  const [drag, over] = useState(false)
  const pending = useRef(false)
  const replace = useCallback((session: Session) => {
    if (
      pending.current &&
      !confirm(
        'Opening a different diff will discard this session’s drafts and local comments. Continue?',
      )
    )
      return false
    pending.current = false
    load(session)
    reset((n) => n + 1)
    return true
  }, [])
  useEffect(() => {
    async function file(f: File) {
      try {
        replace({ review: localReview(await f.text(), f.name) })
      } catch (e) {
        notify(message(e))
      }
    }
    const enter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault()
        over(true)
      }
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) over(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      over(false)
      const f = e.dataTransfer?.files[0]
      if (f) file(f)
    }
    const offer = (e: Event) => {
      e.preventDefault()
      prompt(e as Prompt)
    }
    const installed = () => prompt(undefined)
    const guard = (e: BeforeUnloadEvent) => {
      if (pending.current) e.preventDefault()
    }
    const launch = (
      window as Window & {
        launchQueue?: { setConsumer: (fn: (arg: { files: FileSystemFileHandle[] }) => void) => void }
      }
    ).launchQueue
    launch?.setConsumer(async ({ files }) => {
      if (files.length) file(await files[0].getFile())
    })
    window.addEventListener('beforeinstallprompt', offer)
    window.addEventListener('appinstalled', installed)
    window.addEventListener('beforeunload', guard)
    window.addEventListener('dragover', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('appinstalled', installed)
      window.removeEventListener('beforeunload', guard)
      window.removeEventListener('dragover', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [replace])
  useEffect(() => {
    saveLocal('settings', settings)
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', settings.light ? '#ffffff' : '#111216')
  }, [settings])
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => notify(''), 4500)
      return () => clearTimeout(id)
    }
  }, [toast])
  const set = useCallback((patch: Partial<Settings>) => save((s) => ({ ...s, ...patch })), [])
  return (
    <div className={'app ' + (settings.light ? 'light' : 'dark')}>
      <Workspace
        key={sequence}
        session={session}
        set={set}
        settings={settings}
        toast={notify}
        replace={replace}
        dirty={pending}
        install={install}
      />
      {drag && <div className="dragging">Drop a patch to open it</div>}
      {toast && (
        <button className="toast" role="status" onClick={() => notify('')}>
          {toast}
          <X />
        </button>
      )}
    </div>
  )
}
function Workspace({
  session,
  set,
  settings,
  toast,
  replace,
  dirty,
  install,
}: {
  session: Session
  set: (s: Partial<Settings>) => void
  settings: Settings
  toast: (msg: string) => void
  replace: (s: Session) => boolean
  dirty: { current: boolean }
  install?: Prompt
}) {
  const { review, api } = session
  const [sharedUrl] = useState(() => new URLSearchParams(location.hash.slice(1)).get('mr'))
  const [dialog, open] = useState<Dialog>(sharedUrl ? 'open' : null)
  useEffect(() => {
    if (sharedUrl) history.replaceState(null, '', location.pathname)
  }, [sharedUrl])
  const [sidebar, showSidebar] = useState(!mobile())
  useEffect(() => {
    const breakpoint = window.matchMedia('(max-width: 820px)')
    const resize = () => showSidebar(!breakpoint.matches)
    breakpoint.addEventListener('change', resize)
    return () => breakpoint.removeEventListener('change', resize)
  }, [])
  const [query, search] = useState('')
  const [hideViewed, hide] = useState(false)
  const [viewed, view] = useState(() => new Set(readLocal<string[]>(review.key, [])))
  const [collapsed, fold] = useState(new Set<string>())
  const [selected, select] = useState(review.files[0]?.id)
  const [expandDirs, expand] = useState<string[]>([])
  const [jump, setJump] = useState<Jump | null>(null)
  const [playing, play] = useState(false)
  const [busy, wait] = useState(false)
  const [rev, revision] = useState<Revision>()
  const [comparison, compare] = useState<{ files: Change[]; refs?: Refs }>({
    files: review.files,
    refs: review.refs,
  })
  const [imageFile, showImage] = useState<Change>()
  const [full, showFull] = useState(new Map<string, Change>())
  const [findings, analyzed] = useState<Finding[]>([])
  const [finding, inspect] = useState<Finding>()
  const [threads, updateThreads] = useState(review.threads)
  const [thread, discuss] = useState<Discussion>()
  const [target, compose] = useState<Target>()
  const [drafts, draft] = useState<Draft[]>([])
  const [editing, edit] = useState(-1)
  const [summary, write] = useState('')
  const [approved, approve] = useState(!!review.approved)
  const [inDiff, find] = useState<string | null>(null)
  const [result, index] = useState(0)
  const [controller] = useState(() => new AbortController())
  const isDirty = !!(drafts.length || summary || (!api && (threads !== review.threads || approved)))
  useEffect(() => {
    dirty.current = isDirty
  }, [isDirty, dirty])
  useEffect(() => () => controller.abort(), [controller])
  useEffect(() => {
    if (dialog) play(false)
  }, [dialog])
  useEffect(() => {
    saveLocal(review.key, [...viewed])
  }, [review.key, viewed])
  const files = useMemo(() => comparison.files.map((f) => full.get(f.id) ?? f), [full, comparison])
  const all = useMemo(() => totals(files), [files])
  const matchingFiles = useMemo(() => {
    const excluded = exclusionFilter(settings.patterns)
    return files.filter(
      (f) =>
        !excluded(f.path) &&
        (!settings.generated || !f.generated) &&
        f.path.toLowerCase().includes(query.toLowerCase().trim()),
    )
  }, [files, settings.generated, settings.patterns, query])
  const visible = useMemo(
    () => (hideViewed ? matchingFiles.filter((f) => !viewed.has(f.id)) : matchingFiles),
    [matchingFiles, hideViewed, viewed],
  )
  const file = visible.find((f) => f.id === selected) || visible[0]
  const shown = useMemo(() => (settings.one && file ? [file] : visible), [file, visible, settings.one])
  const filtered = !!settings.patterns || settings.generated
  const relevant = useMemo(
    () => threads.filter((t) => !t.head || t.head === comparison.refs?.head_sha),
    [threads, comparison],
  )
  useEffect(() => {
    document.title = review.title + ' · Diffshift'
    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => analyzed(e.data)
    worker.onerror = () => toast('Could not run local analysis.')
    worker.postMessage(files.map(({ id, path, hunks }) => ({ id, path, hunks })))
    return () => worker.terminate()
  }, [files, toast, review.title])
  const clear = () => {
    set({ patterns: '', generated: false })
    hide(false)
    search('')
  }
  const close = () => open(null)
  const active = useCallback((f: Change) => select(f.id), [])
  const go = useCallback(
    (f: Change, next?: number, old?: number) => {
      play(false)
      if (!visible.includes(f)) clear()
      select(f.id)
      const parts = f.path.split('/').slice(0, -1)
      expand(parts.map((_, i) => parts.slice(0, i + 1).join('/')))
      fold((previous) => (previous.has(f.id) ? toggleId(previous, f.id) : previous))
      setJump({ id: f.id, next, old })
      if (mobile()) showSidebar(false)
      close()
    },
    [visible, set],
  )
  function mark(f: Change) {
    view((prev) => toggleId(prev, f.id))
  }
  const complete = useCallback(
    (passed: Change[], next?: Change) => {
      view((prev) => {
        if (passed.every((f) => prev.has(f.id))) return prev
        const updated = new Set(prev)
        for (const f of passed) updated.add(f.id)
        return updated
      })
      // Removing a completed file shortens the list above the next header.
      if (hideViewed && next) setJump({ id: next.id })
    },
    [hideViewed],
  )
  function resetProgress() {
    view((prev) => {
      const updated = new Set(prev)
      for (const f of files) updated.delete(f.id)
      return updated
    })
    const first = matchingFiles[0]
    if (first) {
      select(first.id)
      setJump({ id: first.id })
    }
    close()
  }
  function toggle(f: Change) {
    fold((prev) => toggleId(prev, f.id))
  }
  function changeFile(dir: number) {
    const target = visible[visible.indexOf(file) + dir]
    if (target) go(target)
    else toast(dir === 1 ? 'Last file' : 'First file')
  }
  async function loadRevision(r?: Revision) {
    if (busy) return
    play(false)
    wait(true)
    try {
      const data = !r
        ? { files: review.files, refs: review.refs }
        : api
          ? await api.revision(r, controller.signal)
          : { files: exampleCommits[r.id].map((i) => review.files[i]) }
      if (!data.files.length) throw Error('No files available for this comparison.')
      compare(data)
      revision(r)
      showFull(new Map())
      fold(new Set())
      search('')
      select(data.files[0].id)
      setJump({ id: data.files[0].id })
    } catch (e) {
      if (!controller.signal.aborted) toast(message(e))
    } finally {
      wait(false)
    }
  }
  async function refresh() {
    if (!api || busy) return
    wait(true)
    try {
      replace({ review: await api.load(controller.signal), api })
    } catch (e) {
      if (!controller.signal.aborted) toast(message(e))
    } finally {
      wait(false)
    }
  }
  async function context(f: Change) {
    if (busy) return
    if (api && raster(f)) {
      showImage(f)
      open('images')
      return
    }
    const next = new Map(full)
    try {
      if (next.has(f.id)) next.delete(f.id)
      else if (f.sources)
        next.set(f.id, { ...f, hunks: fromSources(f.path, ...f.sources, 0, Infinity).hunks })
      else if (api && comparison.refs) {
        wait(true)
        next.set(f.id, await api.fullFile(f, comparison.refs, controller.signal))
      }
      showFull(next)
      go(f)
    } catch (e) {
      if (!controller.signal.aborted) toast(message(e))
    } finally {
      wait(false)
    }
  }
  function update(d: Discussion) {
    updateThreads((prev) =>
      prev.some((t) => t.id === d.id) ? prev.map((t) => (t.id === d.id ? d : t)) : [...prev, d],
    )
  }
  function discussion(d?: Discussion) {
    discuss(d)
    open('threads')
  }
  function analysis(f?: Finding) {
    inspect(f)
    open('analysis')
  }
  function comment(t: Target, i = -1) {
    if (rev && api) {
      toast('Switch to all commits to comment on the current diff.')
      return
    }
    compose(t)
    edit(i)
    open('comment')
  }
  const matches = useMemo(() => {
    if (!inDiff) return []
    const needle = inDiff.toLowerCase(),
      results: Target[] = []
    for (const f of visible)
      for (const h of f.hunks)
        for (const line of h.lines)
          if (line.text.toLowerCase().includes(needle)) results.push({ file: f, line })
    return results
  }, [inDiff, visible])
  const lastSearch = useRef<string | null>(null)
  useEffect(() => {
    index(0)
    // Hiding a viewed file updates the match list. Only a new search should
    // move the reader and pause auto-scroll.
    if (lastSearch.current === inDiff) return
    lastSearch.current = inDiff
    const first = matches[0]
    if (first) go(first.file, first.line?.next, first.line?.old)
  }, [inDiff, matches, go])
  function nextMatch(step: number) {
    if (!matches.length) return
    const n = (result + step + matches.length) % matches.length
    index(n)
    const { file, line } = matches[n]
    go(file, line?.next, line?.old)
  }
  function showFind() {
    play(false)
    find(inDiff || '')
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#find')?.select())
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog) return
      if (e.key === 'Escape') {
        play(false)
        find(null)
        if (mobile()) showSidebar(false)
        ;(document.activeElement as HTMLElement)?.blur()
        return
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'o') {
          e.preventDefault()
          open('open')
        }
        if (e.key === 'f') {
          e.preventDefault()
          showFind()
        }
        return
      }
      if (e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
        return
      const pos = speeds.indexOf(settings.speed)
      switch (e.key.toLowerCase()) {
        case '/':
          showSidebar(true)
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#files')?.focus())
          break
        case '?':
          open('keys')
          break
        case ' ':
          if (e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return
          play((p) => !p)
          break
        case 'j':
        case ']':
          changeFile(1)
          break
        case 'k':
        case '[':
          changeFile(-1)
          break
        case 'v':
          if (file) mark(file)
          break
        case 'c':
          if (file) toggle(file)
          break
        case 'a':
          set({ adaptive: !settings.adaptive })
          break
        case 's':
          set({ split: !settings.split })
          break
        case '=':
        case '+':
          set({ speed: speeds[pos + 1] || settings.speed })
          break
        case '-':
          set({ speed: speeds[pos - 1] || settings.speed })
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const { project, title, iid, state, source, target: branch, author, pipeline, url } = review
  const commitCount = review.revisions.filter((r) => r.kind === 'Commit').length
  const passed = pipeline === 'success'
  const ratio = all.added / (all.added + all.removed || 1)
  const totalGreen = Math.max(all.added ? 1 : 0, Math.min(all.removed ? 4 : 5, Math.round(ratio * 5)))
  const gitURL =
    api && comparison.refs
      ? (f: Change) =>
          url!.split('/-/merge_requests/')[0] +
          '/-/blob/' +
          (f.status === 'Deleted' ? comparison.refs!.base_sha : comparison.refs!.head_sha) +
          '/' +
          f.path.split('/').map(encodeURIComponent).join('/')
      : undefined
  return (
    <>
      <header>
        <div className="global">
          <div className="brand">
            <img src="./mark.svg" alt="" />
            Diffshift
          </div>
          <i className="sep" />
          <button className="breadcrumb" onClick={() => open('info')} title="Review details">
            {iid ? <GitlabMark /> : <FileDiff />}
            {project.split('/').map((part, i, list) => (
              <span className={i === list.length - 1 ? 'last' : ''} key={i}>
                {i > 0 && <em>/</em>}
                {part.trim()}
              </span>
            ))}
            <ChevronDown />
          </button>
          {review.example && (
            <button className="sample" onClick={() => open('open')}>
              Sample
            </button>
          )}
          <span className="spacer" />
          <button className="outlined open" onClick={() => open('open')}>
            <FolderOpen />
            Open diff
          </button>
          <i className="sep" />
          <IconButton title="Keyboard shortcuts (?)" className="keyboard" onClick={() => open('keys')}>
            <Keyboard />
          </IconButton>
          <IconButton
            title={settings.light ? 'Switch to dark mode' : 'Switch to light mode'}
            onClick={() => set({ light: !settings.light })}
          >
            {settings.light ? <Moon /> : <Sun />}
          </IconButton>
          <IconButton title="Settings" onClick={() => open('settings')}>
            <Gear />
          </IconButton>
        </div>
        <div className="overview">
          <div className="details">
            <div className="heading">
              <h1 onClick={() => open('info')} title={title}>
                {title}
              </h1>
              {iid && (
                <button onClick={() => open('info')} className="iid">
                  !{iid}
                </button>
              )}
              {state && (
                <span className={'state ' + state}>
                  {state === 'merged' ? <GitMerge /> : <GitPullRequest />}
                  {state === 'opened' ? 'Open' : state}
                </span>
              )}
            </div>
            <div className="metadata">
              {author ? (
                <>
                  <span className="avatar">
                    {author
                      .split(' ')
                      .map((s) => s[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                  <b>{author}</b>
                  <i>·</i>
                  <span className="branch-name">
                    <GitBranch />
                    {source}
                  </span>
                  <ArrowRight />
                  <span className="branch-name">{branch}</span>
                  {pipeline && (
                    <>
                      <i className="pipe">·</i>
                      <span className={'pipeline ' + (passed ? 'green' : '')}>
                        {passed ? <CircleCheck /> : <History />}Pipeline {passed ? 'passed' : pipeline}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span className="pipeline">
                  <FileDiff />
                  Local patch · {files.length} files
                </span>
              )}
              {approved && <span className="green">Approved</span>}
            </div>
          </div>
          <span className="spacer" />
          <div className="review-actions">
            <button className="outlined" aria-label="Discussions" onClick={() => discussion()}>
              <MessageSquare />
              <span>Discussions</span>
              <span className="count">{threads.length}</span>
            </button>
            <button
              className="primary"
              onClick={() => {
                if (rev && api) {
                  toast('Return to all commits to review the current changes.')
                  return
                }
                open('review')
              }}
            >
              <span>
                Review<span className="review-suffix"> changes</span>
              </span>
              {drafts.length > 0 && <span className="count">{drafts.length}</span>}
              <ChevronDown />
            </button>
          </div>
        </div>
      </header>
      <div className="layout">
        {sidebar && (
          <>
            <div className="scrim" onClick={() => showSidebar(false)} />
            <Sidebar
              files={visible}
              active={file}
              viewed={viewed}
              go={go}
              query={query}
              search={search}
              filtered={filtered}
              filter={() => open('filters')}
              hideViewed={hideViewed}
              hide={hide}
              resetProgress={() => open('resetProgress')}
              all={files}
              toggle={() => showSidebar(false)}
              expanded={expandDirs}
              onExpand={expand}
            />
          </>
        )}
        <main>
          <div className="toolbar">
            {!sidebar && (
              <IconButton title="Show file browser" onClick={() => showSidebar(true)}>
                <PanelLeftOpen />
              </IconButton>
            )}
            {commitCount || review.revisions.length ? (
              <Pop
                label="Compare revisions"
                className="commits"
                buttonClass="plain"
                trigger={
                  <>
                    <GitCommitHorizontal />
                    <span>{rev ? rev.title : 'All commits'}</span>
                    <ChevronDown />
                  </>
                }
              >
                {(close) => (
                  <>
                    {api && (
                      <button
                        onClick={() => {
                          close()
                          open('range')
                        }}
                      >
                        <History />
                        Compare two revisions…
                      </button>
                    )}
                    <button
                      onClick={() => {
                        close()
                        loadRevision()
                      }}
                    >
                      <GitMerge />
                      All commits ({commitCount}){!rev && <Check />}
                    </button>
                    {review.revisions.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => {
                          close()
                          loadRevision(r)
                        }}
                      >
                        {r.kind === 'Commit' ? <GitCommitHorizontal /> : <History />}
                        <span>{r.title}</span>
                        {rev === r && <Check />}
                      </button>
                    ))}
                  </>
                )}
              </Pop>
            ) : (
              <button className="plain" onClick={() => open('info')}>
                <FileDiff />
                All changes
              </button>
            )}
            <i className="sep summary-sep" />
            <Stats {...all} />
            <div className="mini-bar">
              {Array.from({ length: 5 }, (_, i) => (
                <i key={i} className={i < totalGreen ? 'plus' : 'minus'} />
              ))}
            </div>
            {api && (
              <IconButton title="Refresh merge request" disabled={busy} onClick={refresh}>
                <RefreshCw />
              </IconButton>
            )}
            <span className="spacer" />
            <button
              className="analysis"
              onClick={() => analysis()}
              aria-label={'Code analysis, ' + findings.length + ' findings'}
            >
              <ScanLine />
              <span>Analysis</span>
              <span className="count">{findings.length}</span>
            </button>
            <i className="sep" />
            <div className="segmented">
              {[false, true].map((split) => (
                <button
                  key={String(split)}
                  className={split === settings.split ? 'on' : ''}
                  aria-label={split ? 'Split' : 'Unified'}
                  aria-pressed={split === settings.split}
                  onClick={() => set({ split })}
                >
                  {split ? <Columns2 /> : <Rows2 />}
                  <span>{split ? 'Split' : 'Unified'}</span>
                </button>
              ))}
            </div>
            <IconButton title="Find in diff" onClick={showFind}>
              <Search />
            </IconButton>
            <Pop label="Diff preferences" trigger={<SlidersHorizontal />}>
              {(close) => (
                <div className="options">
                  <BasicOptions settings={settings} set={set} />
                  <hr />
                  <button
                    onClick={() => {
                      fold(collapsed.size ? new Set() : new Set(files.map((f) => f.id)))
                      close()
                    }}
                  >
                    {collapsed.size ? <ChevronsUpDown /> : <ChevronsDownUp />}
                    {collapsed.size ? 'Expand all files' : 'Collapse all files'}
                  </button>
                  <button
                    onClick={() => {
                      close()
                      download(
                        (!rev && review.raw) || files.map((f) => f.raw.replace(/\n*$/, '\n')).join(''),
                        'changes.diff',
                      )
                    }}
                  >
                    <Download />
                    Download diff
                  </button>
                </div>
              )}
            </Pop>
          </div>
          {inDiff !== null && (
            <div className="find">
              <Search />
              <input
                placeholder="Find in diff"
                id="find"
                aria-label="Find text"
                value={inDiff}
                onChange={(e) => find(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') nextMatch(e.shiftKey ? -1 : 1)
                }}
              />
              <span>
                {matches.length ? result + 1 : 0} / {matches.length}
              </span>
              <IconButton title="Previous match" onClick={() => nextMatch(-1)}>
                <ArrowUp />
              </IconButton>
              <IconButton title="Next match" onClick={() => nextMatch(1)}>
                <ArrowDown />
              </IconButton>
              <IconButton title="Close search" onClick={() => find(null)}>
                <X />
              </IconButton>
            </div>
          )}
          {busy && <div className="loading">Loading changes…</div>}
          {review.warning && (
            <div className="warning">
              {review.warning}{' '}
              {api && !api.authenticated && <button onClick={() => open('open')}>Connect</button>}
            </div>
          )}
          {rev && api && (
            <div className="warning">
              Viewing a separate comparison.{' '}
              <button onClick={() => loadRevision()}>Return to all commits</button>
            </div>
          )}
          <Viewer
            files={shown}
            viewed={viewed}
            mark={mark}
            complete={complete}
            active={active}
            jump={jump}
            collapsed={collapsed}
            fold={toggle}
            full={new Set(full.keys())}
            expand={context}
            canExpand={!!api || !!review.example}
            settings={settings}
            set={set}
            playing={playing}
            play={play}
            comment={comment}
            findings={findings}
            inspect={analysis}
            discussions={relevant}
            discuss={discussion}
            toast={toast}
            gitURL={gitURL}
            clear={clear}
            search={inDiff || ''}
          />
          {settings.one && (
            <div className="single-nav">
              <button onClick={() => changeFile(-1)}>Previous</button>
              {visible.indexOf(file) + 1} / {visible.length}
              <button onClick={() => changeFile(1)}>
                Next
                <ChevronRight />
              </button>
            </div>
          )}
        </main>
      </div>
      {dialog === 'resetProgress' && (
        <Modal title="Reset review progress?" close={close}>
          <p>
            Clear viewed marks for all files in this comparison, including hidden files, and return to
            the start. Your drafts and discussions will stay intact.
          </p>
          <div className="actions">
            <span className="spacer" />
            <button className="outlined" data-focus onClick={close}>
              Cancel
            </button>
            <button className="primary" onClick={resetProgress}>
              Reset progress
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'range' && <RangeDialog review={review} close={close} choose={loadRevision} />}
      {dialog === 'images' && api && imageFile && comparison.refs && (
        <Images
          refs={comparison.refs}
          api={api}
          file={imageFile}
          close={close}
          comment={rev ? undefined : comment}
          threads={relevant}
          openThread={discussion}
        />
      )}
      {dialog === 'open' && (
        <OpenDialog
          close={close}
          load={(s) => {
            if (!replace(s)) close()
          }}
          previous={url || sharedUrl || undefined}
        />
      )}
      {dialog === 'keys' && <Shortcuts close={close} />}
      {dialog === 'settings' && (
        <Preferences
          close={close}
          settings={settings}
          set={set}
          install={install}
          keys={() => open('keys')}
        />
      )}
      {dialog === 'filters' && <Filters close={close} files={files} settings={settings} set={set} />}
      {dialog === 'analysis' && (
        <Findings close={close} files={files} findings={findings} selected={finding} jump={go} />
      )}
      {dialog === 'threads' && (
        <Threads
          close={close}
          selected={thread}
          threads={threads}
          api={api}
          local={!api}
          update={update}
          choose={(d) => {
            const f = files.find((f) => f.path === d.path)
            if (!f || !relevant.includes(d)) return toast('This discussion belongs to another revision.')
            if (d.point && api) {
              showImage(f)
              open('images')
              return
            }
            go(f, d.next, d.old)
          }}
        />
      )}
      {dialog === 'comment' && target && (
        <Compose
          close={close}
          target={target}
          initial={drafts[editing]?.body}
          save={(d) => {
            draft(editing === -1 ? [...drafts, d] : drafts.map((prev, i) => (i === editing ? d : prev)))
            close()
            toast('Draft saved. Open Review changes to finish.')
          }}
        />
      )}
      {dialog === 'review' && (
        <ReviewDialog
          review={review}
          close={close}
          api={api}
          drafts={drafts}
          setDrafts={draft}
          editDraft={(i) => comment(drafts[i].target, i)}
          threads={threads}
          update={update}
          approved={approved}
          approval={approve}
          summary={summary}
          setSummary={write}
          toast={toast}
        />
      )}
      {dialog === 'info' && (
        <Modal title="Review details" close={close}>
          <h3>{title}</h3>
          <p className="help">
            {project} {iid ? ' · !' + iid : ''}
          </p>
          <p className="description">{review.detail || 'No description provided.'}</p>
          {review.example && (
            <p className="help">This is a sample merge request. All actions stay local.</p>
          )}
          {url && (
            <button
              className="outlined"
              onClick={async () => {
                try {
                  const link = new URL('./', location.href)
                  link.hash = new URLSearchParams({ mr: url }).toString()
                  await navigator.clipboard.writeText(link.href)
                  close()
                  toast('Diffshift link copied')
                } catch {
                  toast('Clipboard unavailable')
                }
              }}
            >
              Copy Diffshift link
            </button>
          )}
          <div className="actions">
            {url && (
              <a href={url} target="_blank" rel="noreferrer">
                <ExternalLink />
                View on GitLab
              </a>
            )}
            <span className="spacer" />
            <button className="primary" onClick={() => open('open')}>
              Open another diff
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js')
