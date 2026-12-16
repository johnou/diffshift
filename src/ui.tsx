import { useEffect, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import {
  Check,
  File,
  FileCode2,
  FileText,
  FlaskConical,
  Braces,
  Settings2,
  X,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Search,
  ListFilter,
  ChevronsDownUp,
  ChevronsUpDown,
  PanelLeftClose,
  RotateCcw,
} from 'lucide-react'
import { extension, type Change } from './model'

export function IconButton({
  title,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button className={'icon ' + className} title={title} aria-label={title} {...rest}>
      {children}
    </button>
  )
}
export function Toggle({
  value,
  change,
  label,
}: {
  value: boolean
  change: (v: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-label={label}
      aria-checked={value}
      onClick={() => change(!value)}
    >
      <i />
    </button>
  )
}
export function Option({
  label,
  value,
  change,
}: {
  label: string
  value: boolean
  change: (v: boolean) => void
}) {
  return (
    <div className="option">
      <span>{label}</span>
      <Toggle label={label} value={value} change={change} />
    </div>
  )
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = el.current!
    dialog.showModal()
    const first = dialog.querySelector<HTMLElement>('[data-focus]')
    first?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={el}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="modal-inside">
        <div className="modal-head">
          <h2>{title}</h2>
          <IconButton title="Close" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Pop({
  trigger,
  children,
  label,
  className = '',
  buttonClass = 'icon',
  onOpen,
}: {
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  label: string
  className?: string
  buttonClass?: string
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className={'pop ' + className} ref={ref}>
      <button
        className={buttonClass}
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => {
          if (!open) onOpen?.()
          setOpen(!open)
        }}
      >
        {trigger}
      </button>
      {open && <div className="popup">{children(() => setOpen(false))}</div>}
    </div>
  )
}
export function GitlabMark() {
  return (
    <svg viewBox="0 0 32 32" width="21" height="21" aria-hidden="true">
      <path
        d="M16 30 3.2 20.7A6 6 0 0 1 1 14.3L4.9 2.5a.8.8 0 0 1 1.5 0l3.9 10.1h11.4l3.9-10.1a.8.8 0 0 1 1.5 0L31 14.3a6 6 0 0 1-2.2 6.4z"
        fill="#e64820"
      />
      <path
        d="m16 30-12.8-9.3A6 6 0 0 1 1 14.3l.6-1.7L10 17l6 5 6-5 8.4-4.4.6 1.7a6 6 0 0 1-2.2 6.4z"
        fill="#ff852d"
      />
      <path d="M16 30 5.2 22.2 10 17l6 5 6-5 4.8 5.2z" fill="#ffb043" />
    </svg>
  )
}
export function FileIcon({ path }: { path: string }) {
  const ext = extension(path)
  if (/\.(test|spec)\./.test(path)) return <FlaskConical className="green" />
  if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.jsx')
    return <span className={'lang ' + ext.slice(1, 3)}>{ext.slice(1, 3).toUpperCase()}</span>
  if (ext === '.json') return <Braces className="yellow" />
  if (ext === '.md') return <FileText className="blue" />
  if (path.includes('.env')) return <Settings2 className="muted" />
  return ext ? <FileCode2 className="violet" /> : <File />
}
export function Stats({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="stats">
      <span>+{added}</span>
      <span>−{removed}</span>
    </span>
  )
}
export function CheckBox({ checked }: { checked: boolean }) {
  return <i className={'check ' + (checked ? 'checked' : '')}>{checked && <Check size={12} />}</i>
}
interface Tree {
  dirs: Map<string, Tree>
  files: Change[]
}
const node = (): Tree => ({ dirs: new Map(), files: [] })
function tree(files: Change[]) {
  const root = node()
  for (const file of files) {
    let cur = root
    for (const dir of file.path.split('/').slice(0, -1)) {
      if (!cur.dirs.has(dir)) cur.dirs.set(dir, node())
      cur = cur.dirs.get(dir)!
    }
    cur.files.push(file)
  }
  return root
}
export function Sidebar({
  files,
  active,
  viewed,
  go,
  filter,
  query,
  search,
  filtered,
  toggle,
  hideViewed,
  hide,
  resetProgress,
  all,
  expanded,
  onExpand,
}: {
  files: Change[]
  active?: Change
  viewed: Set<string>
  go: (f: Change) => void
  filter: () => void
  query: string
  search: (s: string) => void
  filtered: boolean
  toggle: () => void
  hideViewed: boolean
  hide: (s: boolean) => void
  resetProgress: () => void
  all: Change[]
  expanded: string[]
  onExpand: (v: string[]) => void
}) {
  const [closed, setClosed] = useState<string[]>([])
  const root = tree(files)
  useEffect(() => {
    if (expanded.length) {
      setClosed((s) => s.filter((path) => !expanded.includes(path)))
      onExpand([])
    }
  }, [expanded, onExpand])
  useEffect(() => {
    const target = document.querySelector('.tree .active') as HTMLElement | null
    target?.scrollIntoView({ block: 'nearest' })
  }, [active?.id, closed])
  const collapse = [...root.dirs.keys()].some((path) => !closed.includes(path))
  function branch(n: Tree, dir = '', level = 0): ReactNode {
    return (
      <div className={level ? 'branch' : ''}>
        {[...n.dirs].map(([name, child]) => {
          const path = dir + name
          const folded = !query && closed.includes(path)
          const Icon = folded ? Folder : FolderOpen
          return (
            <div className="folder" key={path}>
              <button
                aria-expanded={!folded}
                className="dir"
                style={{ paddingLeft: level * 16 + 8 }}
                onClick={() => setClosed(folded ? closed.filter((x) => x !== path) : [...closed, path])}
              >
                {folded ? <ChevronRight /> : <ChevronDown />}
                <Icon className="folder-icon" />
                <span>{name}</span>
              </button>
              {!folded && branch(child, path + '/', level + 1)}
            </div>
          )
        })}
        {n.files.map((f) => (
          <button
            key={f.id}
            title={f.path}
            className={
              'tree-file ' + (f.id === active?.id ? 'active ' : '') + (viewed.has(f.id) ? 'seen' : '')
            }
            style={{ paddingLeft: level * 16 + 28 }}
            onClick={() => go(f)}
          >
            <FileIcon path={f.path} />
            <span className="filename">{f.path.split('/').pop()}</span>
            {viewed.has(f.id) ? (
              <Check className="green" />
            ) : (
              <span className={'status-letter ' + f.status}>{f.status[0]}</span>
            )}
          </button>
        ))}
      </div>
    )
  }
  const done = all.filter((f) => viewed.has(f.id)).length
  return (
    <aside className="sidebar">
      <div className="side-title">
        <b>Files changed</b>
        <span className="count">{files.length}</span>
        <span className="spacer" />
        {root.dirs.size > 0 && (
          <IconButton
            title={collapse ? 'Collapse folders' : 'Expand folders'}
            onClick={() => setClosed(collapse ? [...root.dirs.keys()] : [])}
          >
            {collapse ? <ChevronsDownUp /> : <ChevronsUpDown />}
          </IconButton>
        )}
        <IconButton title="Hide file browser" onClick={toggle}>
          <PanelLeftClose />
        </IconButton>
      </div>
      <div className="filter-bar">
        <label className="filter">
          <Search />
          <input
            id="files"
            placeholder="Filter files..."
            aria-label="Filter files"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query ? (
            <IconButton title="Clear search" onClick={() => search('')}>
              <X />
            </IconButton>
          ) : (
            <kbd>/</kbd>
          )}
        </label>
        <IconButton
          title="Exclude files and patterns"
          className={'outlined ' + (filtered ? 'selected' : '')}
          onClick={filter}
        >
          <ListFilter />
        </IconButton>
      </div>
      <div className="tree">
        {branch(root)}
        {files.length === 0 && <p className="empty">No matching files</p>}
      </div>
      <div className="progress">
        <div className="between">
          <b>Review progress</b>
          <span className="progress-count">
            {done} / {all.length} files
            <IconButton title="Reset review progress" onClick={resetProgress} disabled={!done}>
              <RotateCcw />
            </IconButton>
          </span>
        </div>
        <progress aria-label="Review progress" value={done} max={all.length || 1} />
        <Option label="Hide viewed files" value={hideViewed} change={hide} />
      </div>
    </aside>
  )
}
