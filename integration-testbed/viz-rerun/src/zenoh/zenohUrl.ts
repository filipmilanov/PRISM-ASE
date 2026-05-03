type LocationLike = {
  hostname: string;
  protocol: string;
  search: string;
};

export function defaultZenohUrl(location: Pick<LocationLike, "hostname" | "protocol">): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.hostname || "localhost"}:10000`;
}

export function zenohUrlFromLocation(location: LocationLike): string {
  const configured = new URLSearchParams(location.search).get("zenoh");
  return configured && configured.length > 0 ? configured : defaultZenohUrl(location);
}

export function rerunEpochMsFromLocation(location: LocationLike): number | null {
  const configured = new URLSearchParams(location.search).get("rerun_epoch_ms");
  if (configured === null || configured.length === 0) {
    return null;
  }

  const parsed = Number(configured);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  const truncated = Math.trunc(parsed);
  return truncated > 0 ? truncated : null;
}
