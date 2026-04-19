type ProbeContract = {
  zenoh: {
    topics: Record<string, string>;
    services: Record<string, string>;
  };
};

export function hex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function parseHex(input: string): Uint8Array {
  return Uint8Array.from(input.match(/.{1,2}/g)!.map((pair) => parseInt(pair, 16)));
}

export async function loadProbeContract(): Promise<ProbeContract> {
  const url = new URL("../../docs/zenoh-protocol-probe.json", import.meta.url);
  const content = await Deno.readTextFile(url);
  return JSON.parse(content) as ProbeContract;
}
