// A textarea exposes LF-only text and UTF-16 offsets. Keep its controlled value
// normalized so a render cannot reset the selection by assigning CRLF again.
export function prepareTextarea(source: string) {
  if (!source.includes('\r')) return { value: source, slice: source.slice.bind(source) }

  // Only CRLF changes length. Index the displayed positions of collapsed pairs
  // once per import so dragging the selection never has to rescan the document.
  const pairs: number[] = []
  const value = source.replace(/\r\n?/g, (newline, offset: number) => {
    if (newline.length === 2) pairs.push(offset - pairs.length)
    return '\n'
  })
  function originalOffset(position: number) {
    let lo = 0
    let hi = pairs.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (pairs[mid] < position) lo = mid + 1
      else hi = mid
    }
    return position + lo
  }
  return {
    value,
    slice: (start: number, end: number) => source.slice(originalOffset(start), originalOffset(end)),
  }
}
