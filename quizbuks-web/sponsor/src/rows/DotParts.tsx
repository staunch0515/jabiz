/**
 * A line of parts joined by " · " that wraps only between them, after the "·" (S9 "2 题还没写解析", S38 "恢复码还剩 8 个"
 * at 390: no word or "个" left alone, no line starting with "·"). Each part keeps its "·" on its own line; the text is
 * the line as given.
 */
export function DotParts({ line }: { line: string }) {
  const parts = line.split(' · ')
  return (
    <>
      {parts.map((part, index) => (
        <span key={index}>
          <span className="whitespace-nowrap" data-part>{part}{index < parts.length - 1 && ' ·'}</span>
          {index < parts.length - 1 && ' '}
        </span>
      ))}
    </>
  )
}
