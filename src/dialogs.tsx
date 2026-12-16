import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Clipboard,
  Download,
  FileUp,
  FolderOpen,
  Keyboard,
  Link2,
  Minus,
  Plus,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { example } from './example'
import { gitlab, instance, locate, type Client } from './gitlab'
import {
  localReview,
  extension,
  type Change,
  type Discussion,
  type Finding,
  type Review,
  type Target,
} from './model'
import { GitlabMark, IconButton, Modal, Option } from './ui'
import { download, type Settings } from './Viewer'

export type Session = { review: Review; api?: Client }
type Close = { close: () => void }
export function message(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong.'
}
export function OpenDialog({
  close,
  load,
  previous,
}: { load: (s: Session) => void; previous?: string } & Close) {
  const [tab, select] = useState(0)
  const [url, setURL] = useState(previous || '')
  const [token, setToken] = useState('')
  const [raw, setRaw] = useState('')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const controller = useRef(new AbortController())
  useEffect(() => () => controller.current.abort(), [])
  let base = ''
  try {
    base = locate(url).base
  } catch {
    /* Let people finish typing before showing an error. */
  }
  async function submit(file?: File) {
    fail('')
    wait(true)
    try {
      if (file) load({ review: localReview(await file.text(), file.name) })
      else if (tab === 0) {
        const api = gitlab(url, token.trim())
        const review = await api.load(controller.current.signal)
        if (!controller.current.signal.aborted) load({ api, review })
      } else load({ review: localReview(raw) })
    } catch (e) {
      fail(message(e))
      wait(false)
    }
  }
  return (
    <Modal title="Open diff" close={close}>
      <div className="tabs">
        {['GitLab URL', 'Upload file', 'Paste diff'].map((name, i) => (
          <button
            key={name}
            disabled={busy}
            className={tab === i ? 'on' : ''}
            onClick={() => {
              fail('')
              select(i)
            }}
          >
            {[<GitlabMark />, <FileUp />, <Clipboard />][i]}
            {name}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {tab === 0 ? (
          <>
            <label>
              Merge request URL
              <input
                data-focus
                required
                value={url}
                onChange={(e) => {
                  let next = ''
                  try {
                    next = locate(e.target.value).base
                  } catch {
                    next = ''
                  }
                  if (next !== base) setToken('')
                  setURL(e.target.value)
                }}
                placeholder={(instance || 'https://gitlab.com') + '/group/project/-/merge_requests/42'}
              />
            </label>
            <label>
              Personal access token <span className="muted">· optional for public projects</span>
              <input
                type="password"
                autoComplete="off"
                disabled={!base}
                placeholder="glpat-…"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
            <p className="help">
              Use <code>read_api</code> to read private projects or <code>api</code> to publish reviews.
              Your token stays in memory and is sent only to{' '}
              {base ? (
                <b>
                  {base}
                  {base === instance ? ' via the configured proxy' : ''}
                </b>
              ) : (
                'the selected GitLab host'
              )}
              .
            </p>
          </>
        ) : tab === 1 ? (
          <label className="drop">
            <FolderOpen />
            <strong>Drop a diff or click to browse</strong>
            <span>Git patches and unified diffs</span>
            <input
              type="file"
              accept=".patch,.diff,.txt"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) submit(file)
              }}
            />
          </label>
        ) : (
          <label>
            Unified diff
            <textarea
              rows={10}
              value={raw}
              spellCheck={false}
              onChange={(e) => setRaw(e.target.value)}
              onPaste={(e) => {
                const text = e.clipboardData.getData('text/plain')
                if (!raw && text.length > 32000) {
                  e.preventDefault()
                  setRaw(text)
                }
              }}
              placeholder="diff --git a/file.ts b/file.ts"
              required
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => load({ review: example() })}
          >
            Open sample
          </button>
          <span className="spacer" />
          <button className="outlined" type="button" onClick={close}>
            Cancel
          </button>
          {tab !== 1 && (
            <button className="primary" disabled={busy}>
              {busy ? 'Loading…' : 'Open diff'}
              <ArrowRight />
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}

export function Filters({
  close,
  files,
  settings,
  set,
}: { files: Change[]; settings: Settings; set: (s: Partial<Settings>) => void } & Close) {
  const [patterns, edit] = useState(settings.patterns)
  const [generated, toggle] = useState(settings.generated)
  const terms = patterns
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
  const types = [...new Set(files.map((f) => extension(f.path)).filter(Boolean))].sort()
  return (
    <Modal title="Exclude files" close={close}>
      <p className="help">
        Choose extensions to hide from the file tree and diff. Exclusions apply across reviews on this
        device.
      </p>
      <div className="chips">
        {types.map((x) => (
          <button
            className={terms.includes(x) ? 'selected' : ''}
            key={x}
            onClick={() =>
              edit((terms.includes(x) ? terms.filter((t) => t !== x) : [...terms, x]).join(', '))
            }
          >
            {terms.includes(x) && <Check />}
            {x}
          </button>
        ))}
      </div>
      <label>
        Extensions and path patterns
        <textarea
          data-focus
          rows={3}
          value={patterns}
          onChange={(e) => edit(e.target.value)}
          placeholder=".lock, *.test.ts, **/generated/**"
        />
      </label>
      <p className="help">
        Separate patterns with commas or new lines. Use * within a name, ? for one character and **
        across folders.
      </p>
      <Option label="Hide generated files" value={generated} change={toggle} />
      <div className="actions">
        <button
          className="text-button"
          onClick={() => {
            edit('')
            toggle(false)
          }}
        >
          Reset
        </button>
        <span className="spacer" />
        <button
          className="primary"
          onClick={() => {
            set({ patterns, generated })
            close()
          }}
        >
          Apply filters
        </button>
      </div>
    </Modal>
  )
}
export function BasicOptions({
  settings: s,
  set,
}: {
  settings: Settings
  set: (s: Partial<Settings>) => void
}) {
  return (
    <>
      <Option label="Wrap long lines" value={s.wrap} change={(wrap) => set({ wrap })} />
      <Option label="Ignore whitespace changes" value={s.space} change={(space) => set({ space })} />
      <Option label="One file at a time" value={s.one} change={(one) => set({ one })} />
      <Option
        label="Show discussion markers"
        value={s.showNotes}
        change={(showNotes) => set({ showNotes })}
      />
      <div className="option">
        <span>Code font size</span>
        <div className="rate">
          <IconButton
            title="Decrease font size"
            disabled={s.font <= 11}
            onClick={() => set({ font: s.font - 1 })}
          >
            <Minus />
          </IconButton>
          {s.font}px
          <IconButton
            title="Increase font size"
            disabled={s.font >= 21}
            onClick={() => set({ font: s.font + 1 })}
          >
            <Plus />
          </IconButton>
        </div>
      </div>
    </>
  )
}
export interface Prompt extends Event {
  prompt: () => Promise<void>
}
export function Preferences({
  close,
  settings,
  set,
  install,
  keys,
}: {
  settings: Settings
  set: (s: Partial<Settings>) => void
  install?: Prompt
  keys: () => void
} & Close) {
  return (
    <Modal title="Settings" close={close}>
      <Option label="Light theme" value={settings.light} change={(light) => set({ light })} />
      <BasicOptions settings={settings} set={set} />
      <Option
        label="Adaptive scrolling"
        value={settings.adaptive}
        change={(adaptive) => set({ adaptive })}
      />
      <p className="help">
        Changes speed as you read. Imports run at 3×, boilerplate at 2.5×, declarations at 1.75×, complex
        logic at 0.45× and findings at 0.35× your chosen speed.
      </p>
      <button className="outlined" onClick={keys}>
        <Keyboard /> Keyboard shortcuts
      </button>
      <hr />
      <h3>Install Diffshift</h3>
      {install ? (
        <button className="primary" onClick={() => install.prompt()}>
          <Download />
          Install app
        </button>
      ) : (
        <p className="help">
          On HTTPS or localhost, use your browser’s Install app, Add to Dock or Add to Home Screen
          command where supported. The production build works offline with local patches.
        </p>
      )}
    </Modal>
  )
}
export function Shortcuts({ close }: Close) {
  return (
    <Modal title="Keyboard shortcuts" close={close}>
      {[
        ['Filter files', '/'],
        ['Find in diff', 'Ctrl / ⌘ F'],
        ['Next / previous file', 'J / K'],
        ['Mark current file viewed', 'V'],
        ['Collapse or expand file', 'C'],
        ['Start or pause scrolling', 'Space'],
        ['Decrease / increase speed', '− / +'],
        ['Toggle adaptive scrolling', 'A'],
        ['Switch split / unified view', 'S'],
        ['Open diff', 'Ctrl / ⌘ O'],
        ['Keyboard shortcuts', '?'],
        ['Close or pause', 'Esc'],
      ].map(([label, key]) => (
        <div className="option" key={key}>
          {label}
          <kbd>{key}</kbd>
        </div>
      ))}
    </Modal>
  )
}
export function Findings({
  close,
  files,
  findings,
  jump,
  selected,
}: {
  files: Change[]
  findings: Finding[]
  jump: (f: Change, line: number) => void
  selected?: Finding
} & Close) {
  const sorted = [...findings].sort((a, b) => (a === selected ? -1 : b === selected ? 1 : 0))
  return (
    <Modal title={'Code analysis · ' + findings.length} close={close}>
      <p className="help">
        Local checks on added lines, including syntax-tree checks for complete JavaScript and TypeScript
        snippets. Findings are suggestions and may miss issues outside the diff.
      </p>
      {!sorted.length && <p>No findings in these changes.</p>}
      {sorted.map((f) => {
        const file = files.find((x) => x.id === f.file)!
        return (
          <button className="finding" key={f.file + f.line + f.title} onClick={() => jump(file, f.line)}>
            <TriangleAlert className="yellow" />
            <div>
              <b>{f.title}</b>
              <small>
                {file.path} · {f.line}
              </small>
              <p>{f.detail}</p>
            </div>
            <ArrowRight />
          </button>
        )
      })}
    </Modal>
  )
}
export interface Draft {
  target: Target
  body: string
}
export function Compose({
  close,
  target,
  save,
  initial,
}: { target: Target; save: (d: Draft) => void; initial?: string } & Close) {
  const [body, edit] = useState(initial || '')
  return (
    <Modal title="Add a comment" close={close}>
      <p className="location">
        {target.file.path}
        {target.point
          ? ' · (' + target.point.x + ', ' + target.point.y + ')'
          : target.line
            ? ' · ' + (target.line.next || target.line.old)
            : ''}
      </p>
      {target.line && <pre>{target.line.text}</pre>}
      <textarea
        data-focus
        rows={5}
        value={body}
        onChange={(e) => edit(e.target.value)}
        placeholder="Leave a review comment…"
      />
      <div className="actions">
        {target.line?.next && (
          <button
            className="text-button"
            onClick={() => edit(body + '\n```suggestion:-0+0\n' + target.line!.text + '\n```\n')}
          >
            Insert suggestion
          </button>
        )}
        <span className="spacer" />
        <button
          className="primary"
          disabled={!body.trim()}
          onClick={() => save({ target, body: body.trim() })}
        >
          Save draft
        </button>
      </div>
    </Modal>
  )
}
export function Threads({
  close,
  threads,
  choose,
  selected,
  api,
  update,
  local,
}: {
  threads: Discussion[]
  selected?: Discussion
  api?: Client
  choose: (d: Discussion) => void
  update: (d: Discussion) => void
  local: boolean
} & Close) {
  const [reply, setReply] = useState('')
  const [opened, open] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  async function post(d: Discussion, resolve: boolean) {
    fail('')
    wait(true)
    try {
      const changed = api
        ? await (resolve ? api.resolve(d) : api.reply(d, reply))
        : resolve
          ? { ...d, resolved: !d.resolved }
          : { ...d, notes: [...d.notes, { id: Date.now(), author: 'You', body: reply }] }
      update(changed)
      setReply('')
      open('')
    } catch (e) {
      fail(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title={'Discussions · ' + threads.length}
      close={() => {
        if (!busy) close()
      }}
      wide
    >
      {local && <p className="help">These discussions are local to this session.</p>}
      {!threads.length && <p>No discussions yet. Click a line number to draft a comment.</p>}
      {error && <p role="alert">{error}</p>}
      {[...threads]
        .sort((a, b) => (a.id === selected?.id ? -1 : b.id === selected?.id ? 1 : 0))
        .map((d) => (
          <div className="thread" key={d.id}>
            <div className="between">
              {d.path ? (
                <button className="location" onClick={() => choose(d)}>
                  <Link2 />
                  {d.path}
                  {d.next || d.old ? ' · ' + (d.next || d.old) : ''}
                </button>
              ) : (
                <b>General</b>
              )}
              {d.resolved && <span className="green">Resolved</span>}
            </div>
            {d.notes.map((n) => (
              <div className="note" key={n.id}>
                <b>{n.author}</b>
                <p>{n.body}</p>
              </div>
            ))}
            {!d.individual && (local || api?.authenticated) && (
              <>
                {opened === d.id && (
                  <textarea
                    placeholder="Write a reply…"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                  />
                )}
                <div className="inline">
                  {opened === d.id ? (
                    <button
                      className="primary"
                      disabled={busy || !reply.trim()}
                      onClick={() => post(d, false)}
                    >
                      {api ? 'Reply on GitLab' : 'Save reply'}
                    </button>
                  ) : (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => {
                        setReply('')
                        open(d.id)
                      }}
                    >
                      Reply
                    </button>
                  )}
                  {d.resolvable && (
                    <button className="text-button" disabled={busy} onClick={() => post(d, true)}>
                      {d.resolved ? 'Reopen' : 'Resolve'}
                      {api ? ' on GitLab' : ''}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
    </Modal>
  )
}
export function ReviewDialog({
  close,
  review,
  api,
  drafts,
  setDrafts,
  editDraft,
  threads,
  update,
  approved,
  approval,
  summary,
  setSummary,
  toast,
}: {
  review: Review
  api?: Client
  drafts: Draft[]
  setDrafts: (d: Draft[]) => void
  editDraft: (n: number) => void
  threads: Discussion[]
  update: (d: Discussion) => void
  approved: boolean
  approval: (v: boolean) => void
  summary: string
  setSummary: (s: string) => void
  toast: (s: string) => void
} & Close) {
  const [choice, choose] = useState<'comment' | 'approve' | 'undo'>('comment')
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const local = !api
  const writable = local || api.authenticated
  async function submit() {
    wait(true)
    fail('')
    try {
      for (const [index, d] of drafts.entries()) {
        update(api ? await api.comment(d.body, d.target, review.refs) : localThread(d.body, d.target))
        setDrafts(drafts.slice(index + 1))
      }
      if (summary.trim()) {
        update(api ? await api.comment(summary) : localThread(summary))
        setSummary('')
      }
      if (choice !== 'comment') {
        if (api) await api.approve(review.refs!.head_sha, choice === 'undo')
        approval(choice === 'approve')
      }
      toast(local ? 'Review saved in this session' : 'Review submitted to GitLab')
      close()
    } catch (e) {
      fail(message(e) + ' Submitted comments were removed from the draft list.')
    } finally {
      wait(false)
    }
  }
  function exportReview() {
    const body = [
      '# ' + review.title,
      review.url,
      summary,
      ...threads.map((t) =>
        [t.path || 'General', ...t.notes.map((n) => n.author + ': ' + n.body)].join('\n'),
      ),
      ...drafts.map(
        (d) =>
          d.target.file.path + ' ' + (d.target.line?.next || d.target.line?.old || '') + '\n' + d.body,
      ),
    ]
    download(body.filter(Boolean).join('\n\n'), 'review.md')
  }
  return (
    <Modal
      title="Review changes"
      close={() => {
        if (!busy) close()
      }}
    >
      <p className="help">
        {local
          ? 'Local review only. Export your notes before leaving this session.'
          : writable
            ? 'Comments and approval are sent to GitLab when you submit.'
            : 'Open the merge request with a token with api access to publish. You can export your notes below.'}
      </p>
      {review.warning && <p role="alert">{review.warning}</p>}
      {drafts.map((d, i) => (
        <div className="draft" key={i}>
          <button disabled={busy} onClick={() => editDraft(i)}>
            <small>
              {d.target.file.path} · {d.target.line?.next || d.target.line?.old || 'File'}
            </small>
            <p>{d.body}</p>
          </button>
          <IconButton
            title="Remove draft"
            disabled={busy}
            onClick={() => setDrafts(drafts.filter((_, j) => i !== j))}
          >
            <Trash2 />
          </IconButton>
        </div>
      ))}
      <textarea
        data-focus
        rows={4}
        disabled={busy}
        placeholder="Summarize your review…"
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
      />
      {writable && review.iid && (
        <div className="chips">
          <button
            className={choice === 'comment' ? 'selected' : ''}
            disabled={busy}
            onClick={() => choose('comment')}
          >
            Comment
          </button>
          <button
            className={choice !== 'comment' ? 'selected' : ''}
            disabled={busy}
            onClick={() => choose(approved ? 'undo' : 'approve')}
          >
            {approved ? 'Remove approval' : 'Approve'}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button className="text-button" onClick={exportReview}>
          <Download />
          Export notes
        </button>
        <span className="spacer" />
        {writable && (
          <button
            className="primary"
            disabled={busy || (!summary.trim() && !drafts.length && choice === 'comment')}
            onClick={submit}
          >
            {busy ? 'Submitting…' : local ? 'Save locally' : 'Submit to GitLab'}
          </button>
        )}
      </div>
    </Modal>
  )
}
function localThread(body: string, t?: Target): Discussion {
  return {
    id: crypto.randomUUID(),
    notes: [{ id: Date.now(), author: 'You', body }],
    path: t?.file.path,
    point: t?.point,
    next: t?.line?.next,
    old: t?.line?.old,
    resolvable: true,
  }
}
