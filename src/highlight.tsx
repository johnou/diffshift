import { memo, type ReactNode } from 'react'
import { diffWordsWithSpace } from 'diff'
import Prism from 'prismjs'
import 'prismjs/components/prism-typescript'
import 'prismjs/components/prism-jsx'
import 'prismjs/components/prism-tsx'
import 'prismjs/components/prism-json'
import 'prismjs/components/prism-python'
import 'prismjs/components/prism-java'
import 'prismjs/components/prism-c'
import 'prismjs/components/prism-cpp'
import 'prismjs/components/prism-csharp'
import 'prismjs/components/prism-ruby'
import 'prismjs/components/prism-kotlin'
import 'prismjs/components/prism-go'
import 'prismjs/components/prism-rust'
import 'prismjs/components/prism-bash'
import 'prismjs/components/prism-yaml'
import 'prismjs/components/prism-sql'
import 'prismjs/components/prism-php'
import { extension } from './model'
const names: Record<string, string> = {
  as: 'typescript',
  mjs: 'javascript',
  cjs: 'javascript',
  mts: 'typescript',
  h: 'c',
  hpp: 'cpp',
  yml: 'yaml',
  env: 'bash',
  vue: 'markup',
  kt: 'kotlin',
}
function changed(text: string, other?: string) {
  if (!other || text === other || Math.max(text.length, other.length) > 500) return []
  const parts = diffWordsWithSpace(other, text, { maxEditLength: 70 })
  if (!parts) return []
  let offset = 0,
    common = 0
  const ranges = []
  for (const p of parts) {
    if (p.removed) continue
    if (p.added) ranges.push({ start: offset, end: offset + p.value.length })
    else common += p.value.trim().length
    offset += p.value.length
  }
  return common >= Math.max(text.trim().length, other.trim().length) * 0.45 ? ranges : []
}
export const Highlight = memo(function Highlight({
  text,
  path,
  other,
}: {
  text: string
  path: string
  other?: string
}) {
  if (text.length > 1600) return text
  const ext = extension(path).slice(1)
  const grammar = Prism.languages[names[ext] || ext]
  const ranges = changed(text, other)
  let offset = 0
  function render(t: Prism.TokenStream, key = 0): ReactNode {
    if (Array.isArray(t)) return t.map(render)
    if (typeof t !== 'string')
      return (
        <span key={key} className={'token ' + t.type}>
          {render(t.content)}
        </span>
      )
    const start = offset
    offset += t.length
    if (!ranges.length) return t
    let pos = 0
    const children: ReactNode[] = []
    for (const r of ranges) {
      if (r.end <= start || r.start >= offset) continue
      const from = Math.max(r.start - start, 0)
      if (from > pos) children.push(t.slice(pos, from))
      pos = r.end - start
      children.push(<mark key={from}>{t.slice(from, pos)}</mark>)
    }
    children.push(t.slice(pos))
    return children
  }
  try {
    return render(grammar && typeof grammar === 'object' ? Prism.tokenize(text, grammar) : text)
  } catch {
    return text
  }
})
