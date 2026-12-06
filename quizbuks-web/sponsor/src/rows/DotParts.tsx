/**
 * A line of parts joined by " · " that wraps only between them, each part kept on one line (S9 "2 题还没写解析",
 * S38 "恢复码还剩 8 个" at 390: no word or "个" left alone). The text is the line as given.
 */
export function DotParts({ line }: { line: string }) {
  return (
    <>
      {line.split(' · ').map((part, index) => (
        <span key={index}>{index > 0 && ' · '}<span className="whitespace-nowrap">{part}</span></span>
      ))}
    </>
  )
}
