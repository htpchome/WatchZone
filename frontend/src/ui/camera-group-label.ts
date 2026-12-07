interface GroupLabel {
  readonly id: string;
  readonly name: string;
  readonly source: "custom" | "provider";
  readonly scope_name?: string;
  readonly provider_name?: string | null;
}

/** Native ownership stays visible; duplicate names also identify their instance. */
export function cameraGroupLabel(
  group: GroupLabel,
  groups: readonly GroupLabel[],
  customSourceFallback: string,
  providerFallback: string,
): string {
  const owner = (item: GroupLabel) =>
    item.source === "provider"
      ? (item.provider_name ?? providerFallback)
      : undefined;
  const provider = owner(group);
  const label = provider ? `${group.name} (${provider})` : group.name;
  return groups.some(
    (other) =>
      other.id !== group.id &&
      other.name === group.name &&
      owner(other) === provider,
  )
    ? `${label} · ${group.scope_name ?? customSourceFallback}`
    : label;
}
