import type { ProtocolContract } from "../../zenoh-cli/src/contract.ts";

const SENTINEL = "PHASE0_REQUIRED";

function assertNoSentinel(value: unknown, path: string): void {
  if (typeof value === "string" && value === SENTINEL) {
    throw new Error(`protocol contract field '${path}' still equals '${SENTINEL}'`);
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      assertNoSentinel(nested, `${path}.${key}`);
    }
  }
}

export async function loadBrowserContract(): Promise<ProtocolContract> {
  const response = await fetch("/contracts/protocol.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`unable to load protocol contract: HTTP ${response.status}`);
  }

  const contract = await response.json() as ProtocolContract;
  assertNoSentinel(contract, "$");
  return contract;
}
