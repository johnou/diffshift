import { parse } from '@babel/parser'
import type { Node } from '@babel/types'
import type { Change, Finding } from './model.ts'

export type Input = Pick<Change, 'id' | 'path' | 'hunks'>
export function analyze(file: Input) {
  const found: Finding[] = []
  const js = /\.[cm]?[jt]sx?$/.test(file.path)
  const code = js || /\.(java|kt|cs|py|rb|php|c|h|cpp|go|rs|swift|as|scala|vue)$/.test(file.path)
  if (!code) return found
  for (const hunk of file.hunks) {
    const lines = hunk.lines.filter((l) => l.next !== undefined)
    const seen = new Set<string>()
    function report(index: number, title: string, detail: string) {
      const line = lines[index]
      if (line?.kind !== 'add' || !line.next || seen.has(index + title)) return
      seen.add(index + title)
      found.push({ file: file.id, line: line.next, title, detail })
    }
    const source = lines.map((l) => l.text).join('\n')
    let parsed = false
    if (js && source.length < 250000) {
      try {
        const ast = parse(source, {
          sourceType: 'unambiguous',
          allowReturnOutsideFunction: true,
          allowAwaitOutsideFunction: true,
          plugins: ['typescript', ...(file.path.endsWith('ts') ? [] : ['jsx' as const])],
        })
        const pending: Node[] = [ast]
        while (pending.length) {
          const n = pending.pop()!
          const i = (n.loc?.start.line ?? 0) - 1
          if (n.type === 'CatchClause' && !n.body.body.length)
            report(
              i,
              'Empty catch block',
              'This handler discards failures. Consider handling or rethrowing the error.',
            )
          if (n.type === 'DebuggerStatement')
            report(i, 'Debugger statement', 'Remove the breakpoint before merging.')
          if (
            n.type === 'BinaryExpression' &&
            ['==', '!='].includes(n.operator) &&
            n.right.type !== 'NullLiteral' &&
            n.left.type !== 'NullLiteral'
          )
            report(
              i,
              'Loose equality',
              'Check whether implicit type conversion is intended. Consider a strict comparison.',
            )
          if (
            n.type === 'NewExpression' &&
            n.callee.type === 'Identifier' &&
            n.callee.name === 'Promise' &&
            n.arguments[0] &&
            'async' in n.arguments[0] &&
            n.arguments[0].async
          )
            report(
              i,
              'Async Promise executor',
              'An exception in the async executor may leave the outer promise pending.',
            )
          if (n.type === 'TSAnyKeyword')
            report(i, 'Explicit any', 'Use a narrower type or unknown to retain type checking.')
          for (const child of Object.values(n)) {
            if (Array.isArray(child)) {
              for (const item of child) if (typeof item?.type === 'string') pending.push(item)
            } else if (typeof child?.type === 'string') pending.push(child)
          }
        }
        parsed = true
      } catch {
        /* Partial functions in a hunk may not parse independently. */
      }
    }
    for (const [index, line] of lines.entries()) {
      if (line.kind !== 'add') continue
      const text = line.text.trim()
      if (/\b(TODO|FIXME|HACK)\b/.test(text))
        report(
          index,
          'Unfinished work',
          'Check whether this follow-up needs to be addressed before merging.',
        )
      if (/^(\/\/|#|\*|\/\*)/.test(text)) continue
      if (!parsed && js && /^debugger\b/.test(text))
        report(index, 'Debugger statement', 'Remove the breakpoint before merging.')
      if (!parsed && /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(text))
        report(index, 'Empty catch block', 'Check that failures are handled.')
      if (/\b(console\.(log|debug)|System\.out\.println|printStackTrace|binding\.pry)\s*\(/.test(text))
        report(
          index,
          'Debug output',
          'Consider removing diagnostic output or using the application logger.',
        )
      if ((text.match(/&&|\|\||\b(?:and|or)\b/g) || []).length >= 3)
        report(
          index,
          'Complex condition',
          'This condition combines several checks. Consider naming the individual rules or testing the boundary cases.',
        )
      if (/\bset(?:Timeout|Interval)\s*\(.*?,\s*0\s*\)/.test(text))
        report(
          index,
          'Zero delay timer',
          'Confirm that this work needs to run on the next event loop turn.',
        )
    }
  }
  return found
}
