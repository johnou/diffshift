import {
  fromSources,
  gitFile,
  hash,
  position,
  type Change,
  type Discussion,
  type GitDiff,
  type Refs,
  type Review,
  type Revision,
  type Target,
} from './model.ts'

declare const __INSTANCE__: string
export const instance = typeof __INSTANCE__ === 'undefined' ? '' : __INSTANCE__
export function locate(link: string, configured = instance) {
  const url = URL.parse(link.trim())
  if (!url || url.protocol !== 'https:' || url.username || url.password)
    throw Error('Enter an HTTPS GitLab merge request URL.')
  const base = configured && url.href.startsWith(configured + '/') ? configured : url.origin
  const match = url.href
    .slice(base.length)
    .split(/[?#]/)[0]
    .match(/^\/(.+?)\/(?:-\/)?merge_requests\/(\d+)(?:\.(?:diff|patch))?(?:\/.*)?$/)
  if (!match) throw Error('Use a URL like https://gitlab.com/group/project/-/merge_requests/42.')
  const project = decodeURIComponent(match[1])
  if (
    !project.includes('/') ||
    !/^[\w.\-/]+$/.test(project) ||
    project.split('/').some((s) => !s || s === '.' || s === '..')
  )
    throw Error('Invalid project path.')
  return {
    project,
    base,
    iid: Number(match[2]),
    url: base + '/' + project + '/-/merge_requests/' + match[2],
  }
}
interface Mr {
  title: string
  state: string
  description: string
  draft: boolean
  author: { name: string }
  source_branch: string
  target_branch: string
  source_project_id?: number
  diff_refs?: Refs
  head_pipeline?: { status: string }
  changes_count: string
  sha: string
  has_conflicts?: boolean
}
type ApiVersion = {
  id: number
  head_commit_sha: string
  base_commit_sha: string
  start_commit_sha: string
  diffs: GitDiff[]
  state: string
}
type Note = {
  id: number
  body: string
  system: boolean
  author: { name: string }
  resolvable?: boolean
  resolved?: boolean
  position?: ReturnType<typeof position>
}
type ApiDiscussion = { id: string; individual_note: boolean; notes: Note[] }
function toThread(d: ApiDiscussion): Discussion {
  const first = d.notes[0],
    p = first.position
  const point =
    p?.position_type === 'image' && p.width && p.height
      ? { x: p.x ?? 0, y: p.y ?? 0, width: p.width, height: p.height }
      : undefined
  return {
    id: d.id,
    path: p?.new_path || p?.old_path,
    old: p?.old_line,
    next: p?.new_line,
    head: p?.head_sha,
    individual: d.individual_note,
    point,
    resolvable: first.resolvable,
    resolved: first.resolved,
    notes: d.notes.map((n) => ({ id: n.id, body: n.body, author: n.author.name })),
  }
}
export function gitlab(link: string, token: string) {
  const loc = locate(link)
  const root = (loc.base === instance ? '/gitlab-api' : loc.base) + '/api/v4/projects/'
  const project = encodeURIComponent(loc.project)
  const mr = project + '/merge_requests/' + loc.iid
  async function request(path: string, signal?: AbortSignal, method = 'GET', body?: unknown) {
    let result: Response
    try {
      result = await fetch(root + path, {
        method,
        signal,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        headers: {
          ...(token ? { 'PRIVATE-TOKEN': token } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw Error(
        'Could not reach ' +
          loc.base +
          '. Check the network and cross-origin access. For self-managed GitLab, set GITLAB_URL on the Diffshift server.',
      )
    }
    if (!result.ok) {
      const reason: Record<number, string> = {
        401: 'Check your token.',
        403: 'Check token scope and project permissions.',
        404: 'Check the URL and your project access.',
        409: 'Reload changes before reviewing.',
        429: 'Rate limited. Try again later.',
      }
      throw Error(
        'GitLab returned ' + result.status + '. ' + (reason[result.status] || result.statusText),
      )
    }
    return result
  }
  async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
    return (await request(path, signal)).json()
  }
  async function pages<T>(path: string, signal?: AbortSignal) {
    const results: T[] = []
    for (let page = 1; ; page++) {
      const res = await request(path + '?per_page=100&page=' + page, signal)
      const rows: T[] = await res.json()
      if (!Array.isArray(rows)) throw Error('Expected a list from GitLab.')
      results.push(...rows)
      const next = res.headers.get('x-next-page')
      if (next === '' || (!next && rows.length < 100) || !rows.length) break
    }
    return results
  }
  async function discussions(signal?: AbortSignal) {
    const threads = await pages<ApiDiscussion>(mr + '/discussions', signal)
    return threads.filter((d) => d.notes.length && !d.notes[0].system).map(toThread)
  }
  let sourceProject = project
  async function load(signal?: AbortSignal): Promise<Review> {
    const info = await read<Mr>(mr, signal)
    sourceProject = info.source_project_id ? String(info.source_project_id) : project
    const warnings: string[] = [],
      needsToken: string[] = []
    function optional<T>(label: string, job: Promise<T[]>) {
      return job.catch((e: Error) => {
        if (!token && e.message.includes('401')) needsToken.push(label.toLowerCase())
        else warnings.push(label + ' unavailable.')
        return []
      })
    }
    const [diffs, commits, versions, threads, approval] = await Promise.all([
      pages<GitDiff>(mr + '/diffs', signal),
      optional('Commits', pages<{ id: string; title: string }>(mr + '/commits', signal)),
      optional('Versions', pages<ApiVersion>(mr + '/versions', signal)),
      optional('Discussions', discussions(signal)),
      token
        ? read<{ user_has_approved?: boolean }>(mr + '/approvals', signal).catch(() => undefined)
        : undefined,
    ])
    const latest = await read<Mr>(mr, signal)
    if (needsToken.length)
      warnings.push('Open with a GitLab token to load ' + needsToken.sort().join(' and ') + '.')
    if (info.sha !== latest.sha || info.diff_refs?.base_sha !== latest.diff_refs?.base_sha)
      throw Error('The merge request changed during loading. Please reopen it.')
    if (!info.diff_refs || info.sha !== info.diff_refs.head_sha)
      throw Error('GitLab is preparing this diff. Try again shortly.')
    if (!diffs.length) throw Error('GitLab returned no changes for this merge request.')
    const files = diffs.map(gitFile)
    if (
      info.changes_count?.endsWith('+') ||
      Number(info.changes_count) > diffs.length ||
      diffs.some((d) => d.too_large || d.collapsed) ||
      files.some((f) => f.notice?.includes('incomplete'))
    )
      warnings.push('GitLab limited this comparison. Some changes may be missing.')
    if (info.has_conflicts) warnings.push('GitLab reports merge conflicts.')
    const revisions: Revision[] = [
      ...versions
        .filter((v) => v.head_commit_sha)
        .map((v, i) => ({
          id: String(v.id),
          sha: v.head_commit_sha,
          title: 'Version ' + (versions.length - i) + ' · ' + v.head_commit_sha.slice(0, 8),
          kind: 'Version' as const,
        })),
      ...commits.map((c) => ({ id: c.id, title: c.title, kind: 'Commit' as const })),
    ]
    return {
      project: loc.project,
      url: loc.url,
      iid: loc.iid,
      title: info.title,
      state: info.draft ? 'Draft' : info.state,
      source: info.source_branch,
      target: info.target_branch,
      author: info.author.name,
      detail: info.description,
      pipeline: info.head_pipeline?.status,
      key: hash(loc.url),
      approved: approval?.user_has_approved,
      refs: info.diff_refs,
      revisions,
      threads,
      files,
      warning: warnings.join(' '),
    }
  }
  async function revision(rev: Revision, signal?: AbortSignal) {
    if (rev.kind === 'Range' && rev.from && rev.sha) {
      const query = new URLSearchParams({ from: rev.from, to: rev.sha, straight: 'true' })
      const result = await read<{ diffs: GitDiff[]; compare_timeout?: boolean }>(
        project + '/repository/compare?' + query,
        signal,
      )
      if (result.compare_timeout)
        throw Error('GitLab timed out and returned a partial comparison. Choose a smaller range.')
      return {
        files: result.diffs.map(gitFile),
        refs: { head_sha: rev.sha, base_sha: rev.from, start_sha: rev.from },
      }
    }
    if (rev.kind === 'Commit') {
      const path = project + '/repository/commits/' + encodeURIComponent(rev.id)
      const [diffs, commit] = await Promise.all([
        pages<GitDiff>(path + '/diff', signal),
        read<{ parent_ids: string[] }>(path, signal),
      ])
      return {
        files: diffs.map(gitFile),
        refs: { head_sha: rev.id, base_sha: commit.parent_ids[0], start_sha: commit.parent_ids[0] },
      }
    }
    const v = await read<ApiVersion>(mr + '/versions/' + encodeURIComponent(rev.id), signal)
    if (!v.diffs?.length) throw Error('No changes available for this version.')
    return {
      files: v.diffs.map(gitFile),
      refs: { head_sha: v.head_commit_sha, base_sha: v.base_commit_sha, start_sha: v.start_commit_sha },
    }
  }
  async function sources<T>(
    file: Change,
    refs: Refs,
    signal: AbortSignal | undefined,
    decode: (r: Response) => Promise<T>,
    fallback: T,
  ) {
    async function source(id: string, path: string, ref: string) {
      return decode(
        await request(
          id + '/repository/files/' + encodeURIComponent(path) + '/raw?ref=' + encodeURIComponent(ref),
          signal,
        ),
      )
    }
    return Promise.all([
      file.status === 'Added' ? fallback : source(project, file.before, refs.base_sha),
      file.status === 'Deleted' ? fallback : source(sourceProject, file.path, refs.head_sha),
    ])
  }
  async function images(file: Change, refs: Refs, signal?: AbortSignal) {
    return sources<Blob | null>(
      file,
      refs,
      signal,
      async (res) => {
        if (Number(res.headers.get('content-length')) > 16000000)
          throw Error('Image exceeds the 16 MB preview limit.')
        const blob = await res.blob()
        if (blob.size > 16000000) throw Error('Image exceeds the 16 MB preview limit.')
        return blob
      },
      null,
    )
  }
  async function fullFile(file: Change, refs: Refs, signal?: AbortSignal) {
    const [a, b] = await sources(
      file,
      refs,
      signal,
      async (res) => {
        if (Number(res.headers.get('content-length')) > 4000000)
          throw Error('File exceeds the 4 MB expanded view limit.')
        const text = await res.text()
        if (text.length > 4000000 || text.includes('\0'))
          throw Error('Expanded view requires a text file under 4 MB.')
        return text
      },
      '',
    )
    const expanded = fromSources(file.path, a, b, 0, Infinity, file.before)
    return {
      ...file,
      hunks: expanded.hunks,
      notice: expanded.notice,
      added: expanded.added,
      removed: expanded.removed,
    }
  }
  async function comment(body: string, target?: Target, refs?: Refs) {
    if (target && !refs) throw Error('Reload the diff before commenting.')
    const res = await request(mr + '/discussions', undefined, 'POST', {
      body,
      ...(target && refs ? { position: position(target, refs) } : {}),
    })
    return toThread(await res.json())
  }
  async function reply(d: Discussion, body: string) {
    const res = await request(
      mr + '/discussions/' + encodeURIComponent(d.id) + '/notes',
      undefined,
      'POST',
      { body },
    )
    const n: Note = await res.json()
    return { ...d, notes: [...d.notes, { id: n.id, author: n.author.name, body: n.body }] }
  }
  async function resolve(d: Discussion) {
    await request(mr + '/discussions/' + encodeURIComponent(d.id), undefined, 'PUT', {
      resolved: !d.resolved,
    })
    return { ...d, resolved: !d.resolved }
  }
  async function approve(sha: string, undo: boolean) {
    await request(mr + (undo ? '/unapprove' : '/approve'), undefined, 'POST', undo ? undefined : { sha })
  }
  return { load, revision, fullFile, images, comment, reply, resolve, approve, authenticated: !!token }
}
export type Client = ReturnType<typeof gitlab>
