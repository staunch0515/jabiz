import type { ReactNode } from 'react'

/**
 * A section's two columns (D-Q79-5): the form (or list) on the left, an aside with the explanation and a preview
 * on the right from `lg` up; below it the aside follows the form.
 */
export function ProfileColumns({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
      {aside && <aside className="flex flex-col gap-4 lg:sticky lg:top-4" data-testid="profile-aside">{aside}</aside>}
    </div>
  )
}
