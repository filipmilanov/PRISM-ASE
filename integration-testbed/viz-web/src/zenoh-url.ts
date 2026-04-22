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
