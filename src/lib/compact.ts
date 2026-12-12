/** Return null for invalid JSON without exposing source excerpts from parse errors. */
export function compactJson(source: string): string | null {
  try {
    // Validate only. Re-serializing would change numbers, escapes and duplicate keys.
    JSON.parse(source)
  } catch {
    return null
  }

  let compact = ''
  let inString = false
  let start = 0
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (c === '"') inString = !inString
    else if (inString && c === '\\')
      i++ // Skip an escaped quote or backslash.
    else if (!inString && (c === ' ' || c === '\t' || c === '\r' || c === '\n')) {
      compact += source.slice(start, i)
      start = i + 1
    }
  }
  return compact + source.slice(start)
}
