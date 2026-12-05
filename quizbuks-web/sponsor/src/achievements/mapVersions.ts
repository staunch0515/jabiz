import { useQueries } from '@tanstack/react-query'
import type { SponsorMap } from '../qb/tree/api'
import { readSkillVersion, SKILLS_QUERY } from '../tree/skills'
import type { MapVersions } from './how'

/** The caller's maps with the nodes of their version in effect and their open one (the 「怎么得到」 column reads them). */
export function useMapVersions(maps: readonly SponsorMap[] | undefined): MapVersions[] | undefined {
  const own = (maps ?? []).filter((map) => map.status !== 'RETIRED')
  const ids = own.flatMap((map) => [map.currentVersionId, map.openVersionId]).filter((id): id is string => !!id)
  const versions = useQueries({ queries: ids.map((id) => ({ queryKey: [...SKILLS_QUERY, 'version', id],
    queryFn: () => readSkillVersion(id) })) })
  if (maps === undefined || versions.some((v) => v.data === undefined && !v.isError)) return undefined
  const nodesOf = (id: string | null) => (id ? versions[ids.indexOf(id)]?.data ?? [] : [])
  return own.map((map) => ({ treeId: map.treeId, name: map.name, effect: nodesOf(map.currentVersionId),
    open: map.openVersionId && map.openVersionNo != null
      ? { versionNo: map.openVersionNo, nodes: nodesOf(map.openVersionId) } : null }))
}

