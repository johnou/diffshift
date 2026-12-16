import { parsePatch, structuredPatch, formatPatch, type StructuredPatch } from 'diff'

export interface Line {
  kind: 'add' | 'del' | 'same' | 'meta'
  text: string
  old?: number
  next?: number
}
export type Hunk = { label: string; lines: Line[] }
export type Change = {
  id: string
  path: string
  before: string
  status: 'Added' | 'Deleted' | 'Renamed' | 'Modified' | 'Copied'
  added: number
  removed: number
  hunks: Hunk[]
  raw: string
  generated?: boolean
  mode?: string
  notice?: string
  sources?: [string, string]
}
export type ImagePoint = { x: number; y: number; width: number; height: number }
export type Target = { file: Change; line?: Line; point?: ImagePoint }
export type Finding = { file: string; line: number; title: string; detail: string }
export type Comment = { id: number; author: string; body: string }
export type Discussion = {
  id: string
  notes: Comment[]
  resolved?: boolean
  resolvable?: boolean
  individual?: boolean
  path?: string
  old?: number
  next?: number
  head?: string
  point?: ImagePoint
}
export type Revision = {
  id: string
  title: string
  kind: 'Commit' | 'Version' | 'Range'
  sha?: string
  from?: string
}
export type Refs = { base_sha: string; head_sha: string; start_sha: string }
export interface Review {
  title: string
  project: string
  key: string
  files: Change[]
  revisions: Revision[]
  threads: Discussion[]
  author?: string
  iid?: number
  url?: string
  state?: string
  pipeline?: string
  source?: string
  target?: string
  detail?: string
  refs?: Refs
  warning?: string
  raw?: string
  example?: boolean
  approved?: boolean
}
export interface GitDiff {
  old_path: string
  new_path: string
  diff: string
  new_file?: boolean
  deleted_file?: boolean
  renamed_file?: boolean
  generated_file?: boolean
  too_large?: boolean
  collapsed?: boolean
  a_mode?: string
  b_mode?: string
}
export function hash(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
function asChange(p: StructuredPatch, i: number, headers: string[], meta?: GitDiff): Change {
  const added = meta?.new_file || p.isCreate || p.oldFileName === '/dev/null'
  const deleted = meta?.deleted_file || p.isDelete || p.newFileName === '/dev/null'
  const old = meta?.old_path ?? p.oldFileName?.replace(/^a\//, '')
  const next = meta?.new_path ?? p.newFileName?.replace(/^b\//, '')
  const path = (deleted ? old : next) || old || 'untitled-' + (i + 1)
  const before = added ? path : old || path
  const status = added
    ? 'Added'
    : deleted
      ? 'Deleted'
      : p.isCopy
        ? 'Copied'
        : p.isRename || meta?.renamed_file || before !== path
          ? 'Renamed'
          : 'Modified'
  let plus = 0,
    minus = 0
  const hunks = p.hunks.map((h) => {
    let old = h.oldStart,
      n = h.newStart
    const lines = h.lines.map((s): Line => {
      const text = s.slice(1)
      if (s[0] === '+') {
        plus++
        return { kind: 'add', text, next: n++ }
      }
      if (s[0] === '-') {
        minus++
        return { kind: 'del', text, old: old++ }
      }
      if (s[0] === '\\') return { kind: 'meta', text: s }
      return { kind: 'same', text, old: old++, next: n++ }
    })
    return {
      label:
        headers.shift() ||
        `@@ -${h.oldStart - (h.oldLines ? 0 : 1)},${h.oldLines} +${h.newStart - (h.newLines ? 0 : 1)},${h.newLines} @@`,
      lines,
    }
  })
  const a = meta?.a_mode || p.oldMode,
    b = meta?.b_mode || p.newMode
  const mode = a && b && a !== b ? a + ' → ' + b : (a || b) === '100755' ? '+x' : undefined
  const notice = meta?.too_large
    ? 'GitLab omitted this large diff.'
    : meta?.collapsed
      ? 'GitLab collapsed this diff.'
      : p.isBinary
        ? 'Binary file changed.'
        : hunks.length
          ? undefined
          : status === 'Renamed'
            ? 'File renamed without content changes.'
            : mode
              ? 'File mode changed.'
              : 'Empty or binary file. No text changes available.'
  const raw = meta
    ? [
        `diff --git a/${before} b/${path}`,
        ...(added
          ? ['new file mode ' + (b || '100644')]
          : deleted
            ? ['deleted file mode ' + (a || '100644')]
            : status === 'Renamed'
              ? ['rename from ' + before, 'rename to ' + path]
              : a && b && a !== b
                ? ['old mode ' + a, 'new mode ' + b]
                : []),
        ...(meta.diff
          ? [
              '--- ' + (added ? '/dev/null' : 'a/' + before),
              '+++ ' + (deleted ? '/dev/null' : 'b/' + path),
              meta.diff,
            ]
          : []),
      ].join('\n')
    : formatPatch(p)
  return {
    id: i + '-' + hash(path + '\n' + raw),
    path,
    before,
    status,
    hunks,
    raw,
    mode,
    generated: meta?.generated_file,
    notice,
    added: plus,
    removed: minus,
  }
}
export function localReview(input: string, name = 'Pasted diff'): Review {
  const raw = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const headers = raw.match(/^@@ .*$/gm) || []
  // git format-patch ends each message with a signature after the last hunk.
  const body = raw.replace(/^-- \n\d+\.\d+[^\n]*$/gm, '')
  const patches = parsePatch(body).filter((p) => p.isGit || p.hunks.length)
  if (!patches.length) throw Error('No changes found. Use a unified diff with @@ hunks or a Git patch.')
  return {
    key: 'patch-' + hash(raw),
    title: name,
    project: 'Local diff',
    raw,
    files: patches.map((p, i) => asChange(p, i, headers)),
    threads: [],
    revisions: [],
  }
}
export function gitFile(meta: GitDiff, i: number) {
  const diff = (meta.diff || '').replace(/\r\n/g, '\n')
  const empty: StructuredPatch = {
    hunks: [],
    oldFileName: undefined,
    newFileName: undefined,
    oldHeader: undefined,
    newHeader: undefined,
  }
  try {
    const p = diff.startsWith('@@ ') ? parsePatch(diff)[0] : empty
    return asChange(p, i, diff.match(/^@@ .*$/gm) || [], meta)
  } catch {
    // Keep the remaining files accessible if the server cut a hunk short.
    const file = asChange(empty, i, [], meta)
    return { ...file, notice: 'GitLab returned an incomplete or unsupported patch.' }
  }
}
export function fromSources(
  path: string,
  old: string,
  next: string,
  i: number,
  context = 3,
  before = path,
) {
  const p = structuredPatch(
    old ? 'a/' + before : '/dev/null',
    next ? 'b/' + path : '/dev/null',
    old,
    next,
    undefined,
    undefined,
    { context, timeout: 1500 },
  )
  if (!p) throw Error('Comparison took too long. Open this file in GitLab.')
  p.isGit = true
  p.isCreate = !old
  p.isDelete = !next
  const file = asChange(p, i, [])
  file.sources = [old, next]
  return file
}
export function position(target: Target, refs: Refs) {
  const { file, line, point } = target
  return {
    ...refs,
    old_path: file.before,
    new_path: file.path,
    position_type: point ? 'image' : line ? 'text' : 'file',
    ...point,
    ...(line?.old ? { old_line: line.old } : {}),
    ...(line?.next ? { new_line: line.next } : {}),
  }
}
export function raster(file: Change) {
  return /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(file.path)
}
export function totals(files: Change[]) {
  return files.reduce((s, f) => ({ added: s.added + f.added, removed: s.removed + f.removed }), {
    added: 0,
    removed: 0,
  })
}
export function extension(path: string) {
  const name = path.split('/').pop()!
  return name.includes('.') ? '.' + name.split('.').pop()!.toLowerCase() : ''
}

// Match globs by path segment. A bare extension matches at any depth.
export function exclusionFilter(patterns: string) {
  const rules = patterns
    .split(/[,\n]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((s) => {
      if (/^\.\w+$/.test(s)) s = '*' + s
      if (s.endsWith('/')) s += '**'
      const basename = !s.includes('/')
      const parts = s
        .replace(/^\//, '')
        .split('/')
        .map((p) => (p === '**' ? null : p))
      return (path: string) => {
        const names = basename ? [path.split('/').pop()!] : path.split('/')
        let positions = new Set([0])
        for (const rule of parts) {
          if (!positions.size) return false
          const hits = new Set<number>()
          if (rule === null) {
            for (let k = Math.min(...positions); k <= names.length; k++) hits.add(k)
          } else
            for (const k of positions)
              if (k < names.length && matchSegment(names[k], rule)) hits.add(k + 1)
          positions = hits
        }
        return positions.has(names.length)
      }
    })
  return (path: string) => rules.some((rule) => rule(path.toLowerCase()))
}
function matchSegment(str: string, pattern: string) {
  let i = 0,
    j = 0,
    star = -1,
    start = 0
  while (i < str.length) {
    if (pattern[j] === '*') {
      star = j++
      start = i
    } else if (pattern[j] === '?' || pattern[j] === str[i]) {
      i++
      j++
    } else if (star >= 0) {
      j = star + 1
      i = ++start
    } else return false
  }
  return !pattern.slice(j).replaceAll('*', '')
}

export type Pair = { left?: Line; right?: Line; other?: string }
export function align(lines: Line[], split: boolean, ignoreSpace: boolean): Pair[] {
  const pairs: Pair[] = []
  for (let i = 0; i < lines.length;) {
    const first = lines[i]
    if (first.kind === 'same' || first.kind === 'meta') {
      pairs.push({ left: first, right: split ? first : undefined })
      i++
      continue
    }
    const del: Line[] = [],
      add: Line[] = []
    while (lines[i]?.kind === 'del') del.push(lines[i++])
    while (lines[i]?.kind === 'add') add.push(lines[i++])
    if (
      ignoreSpace &&
      del
        .map((l) => l.text)
        .join('')
        .replace(/\s/g, '') ===
        add
          .map((l) => l.text)
          .join('')
          .replace(/\s/g, '')
    ) {
      add.forEach((line, j) => {
        const context: Line = { ...line, old: del[j]?.old, kind: 'same' }
        pairs.push({ left: context, right: split ? context : undefined })
      })
    } else if (split) {
      for (let j = 0; j < Math.max(del.length, add.length); j++)
        pairs.push({ left: del[j], right: add[j] })
    } else {
      del.forEach((left, j) => pairs.push({ left, other: add[j]?.text }))
      add.forEach((left, j) => pairs.push({ left, other: del[j]?.text }))
    }
  }
  return pairs
}
