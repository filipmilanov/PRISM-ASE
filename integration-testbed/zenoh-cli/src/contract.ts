export type ProtocolContract = {
  auth_token_field: string;
  interfaces: {
    topics: Record<string, string>;
    services: Record<string, string>;
  };
  services: {
    get_parameters: string;
    set_parameters: string;
    describe_parameters: string;
  };
  topics: {
    cones: string;
    carstate: string;
    global_path: string;
  };
  cone_enums: {
    color: Record<string, number>;
    source: Record<string, number>;
  };
  zenoh: {
    topics: Record<string, string>;
    services: Record<string, string>;
    reply_keyexpr_rule: string;
    request_framing: { payload: string; attachment: string };
    reply_framing: { payload: string; attachment: string };
  };
};

const SENTINEL = "PHASE0_REQUIRED";

function candidatePaths(): URL[] {
  const candidates: URL[] = [];
  const configured = Deno.env.get("PRISM_PROTOCOL_CONTRACT_PATH");
  if (configured) {
    candidates.push(new URL(`file://${configured}`));
  }
  candidates.push(new URL("file:///opt/prism/contracts/protocol.json"));
  candidates.push(new URL("../../contracts/protocol.json", import.meta.url));
  return candidates;
}

function assertNoSentinel(value: unknown, path: string): void {
  if (typeof value === "string" && value === SENTINEL) {
    throw new Error(
      `protocol contract field '${path}' still equals '${SENTINEL}'; ` +
        `the Phase 2 sub-gate output has not been merged into contracts/protocol.json`,
    );
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      assertNoSentinel(v, `${path}.${k}`);
    }
  }
}

export async function loadContract(): Promise<ProtocolContract> {
  const tried: string[] = [];
  for (const url of candidatePaths()) {
    try {
      const text = await Deno.readTextFile(url);
      const parsed = JSON.parse(text) as ProtocolContract;
      assertNoSentinel(parsed, "$");
      return parsed;
    } catch (err) {
      if (err instanceof Deno.errors.NotFound) {
        tried.push(url.pathname);
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Unable to locate protocol contract. Tried: ${tried.join(", ")}`);
}
