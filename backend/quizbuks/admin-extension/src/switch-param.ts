import kinds from './switch-param-kinds.json'

/*
 * The values of a controlled change to one of the switches these pages propose (AI, AI prospecting). Until the
 * setup's first value is published the parameter does not exist, and a change that creates it must give its kind
 * (platform `ParamEntities.KIND`): the same kind and description `QB_SETUP` proposes, kept in
 * `switch-param-kinds.json` and checked against the backend `QbParams` by `SwitchParamKindsTest`.
 */

export type SwitchParamKey = keyof typeof kinds

/** The `values` of `CONTROL_CHANGE_PROPOSE` for the key; the kind and description only when it does not exist yet. */
export function switchParamValues(key: SwitchParamKey, value: string, exists: boolean): Record<string, unknown> {
  if (exists) return { paramKey: key, value }
  const { valueKind, description } = kinds[key]
  return { paramKey: key, valueKind, value, description }
}
