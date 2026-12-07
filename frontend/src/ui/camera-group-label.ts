interface GroupLabel {
  readonly id: string;
  readonly name: string;
  readonly scope_name?: string;
}

/** Qualify source only when two visible groups otherwise have the same label. */
export function cameraGroupLabel(
  group: GroupLabel,
  groups: readonly GroupLabel[],
  sourceFallback: string,
): string {
  return groups.some(
    (other) => other.id !== group.id && other.name === group.name,
  )
    ? `${group.name} · ${group.scope_name ?? sourceFallback}`
    : group.name;
}
