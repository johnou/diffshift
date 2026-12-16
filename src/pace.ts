export type Pace =
  'Imports' | 'Boilerplate' | 'Declarations' | 'Logic' | 'Complex logic' | 'Context' | 'Finding'
export const multipliers: Record<Pace, number> = {
  Imports: 3,
  Boilerplate: 2.5,
  Declarations: 1.75,
  Logic: 1,
  'Complex logic': 0.45,
  Context: 1.45,
  Finding: 0.35,
}
export function pace(text: string, context = false): Pace {
  const s = text.trim()
  if (!s || /^[{}()[\];,]*$/.test(s) || /^(?:\/\/|\*|\/\*|# )/.test(s)) return 'Boilerplate'
  if (/^(?:import\b|from\s+\S+\s+import\b|using\s|#include\b|package\s|require\s)|=\s*require\(/.test(s))
    return 'Imports'
  if (
    /\b(if|elif|switch|case|catch|for|while|throw|except|unless|await|synchronized|match)\b|&&|\|\||\?[^?.].*:/u.test(
      s,
    ) ||
    s.length > 110
  )
    return 'Complex logic'
  if (
    /\b(?:[gs]et[A-Z]\w*|[gs]et\s+\w+)\s*\(|^(?:return\s+)?(?:this|self)\.\w+\s*(?:=\s*\w+)?;?$/.test(s)
  )
    return 'Boilerplate'
  if (
    /^(?:(?:export|public|private|final|readonly|static|protected)\s+)*(?:(?:const|let|var|val|int|boolean|String|long|double|float|bool|char|def|type|interface|enum)\s+|\w+\??:\s*\w+)/.test(
      s,
    ) &&
    !/[()]/.test(s)
  )
    return 'Declarations'
  return context ? 'Context' : 'Logic'
}
