import { Reply, Sample, Session } from "@eclipse-zenoh/zenoh-ts";

import { buildServiceKeyExpr } from "./keyexpr.ts";

const LIVELINESS_PREFIX = "@ros2_lv";
const SERVICE_SERVER_KIND = "SS";

export type DiscoveredService = {
  rosName: string;
  nodeName: string;
  namespace: string;
  fullNodeName: string;
  keyExpr: string;
  tokenKeyExpr: string;
  typeName: string;
  typeHash: string;
};

type LivelinessToken = {
  domainId: number;
  entityKind: string;
  namespace: string;
  nodeName: string;
  qualifiedName: string;
  typeName: string;
  typeHash: string;
};

function demangleName(token: string): string {
  return token.replaceAll("%", "/");
}

function canonicalNamespace(namespace: string): string {
  return namespace === "/" ? "/" : namespace.replace(/\/+$/, "");
}

function fullNodeName(namespace: string, nodeName: string): string {
  const canonical = canonicalNamespace(namespace);
  return canonical === "/" ? `/${nodeName}` : `${canonical}/${nodeName}`;
}

export function parseLivelinessToken(tokenKeyExpr: string): LivelinessToken | null {
  const parts = tokenKeyExpr.split("/");
  if (parts[0] !== LIVELINESS_PREFIX || parts.length < 13) {
    return null;
  }

  const domainId = Number.parseInt(parts[1] ?? "", 10);
  const entityKind = parts[5] ?? "";
  const namespace = demangleName(parts[7] ?? "");
  const nodeName = parts[8] ?? "";
  const qualifiedName = demangleName(parts[9] ?? "");
  const typeName = parts[10] ?? "";
  const typeHash = parts[11] ?? "";

  if (!Number.isFinite(domainId) || !nodeName || !qualifiedName || !typeName || !typeHash) {
    return null;
  }

  return {
    domainId,
    entityKind,
    namespace,
    nodeName,
    qualifiedName,
    typeName,
    typeHash,
  };
}

export class ServiceDiscovery {
  private snapshotPromise: Promise<Map<string, DiscoveredService[]>> | null = null;

  constructor(
    private readonly session: Session,
    private readonly rosDomainId: number,
  ) {}

  async resolve(rosName: string): Promise<DiscoveredService> {
    let matches = (await this.snapshot()).get(rosName) ?? [];
    if (matches.length === 0) {
      this.snapshotPromise = null;
      matches = (await this.snapshot()).get(rosName) ?? [];
    }
    if (matches.length === 0) {
      throw new Error(`no live service server found for ${rosName}`);
    }
    if (matches.length > 1) {
      const nodes = matches.map((match) => match.fullNodeName).sort().join(", ");
      throw new Error(`multiple live service servers found for ${rosName}: ${nodes}`);
    }
    const match = matches[0];
    if (!match) {
      throw new Error(`no live service server found for ${rosName}`);
    }
    return match;
  }

  private async snapshot(): Promise<Map<string, DiscoveredService[]>> {
    if (this.snapshotPromise === null) {
      this.snapshotPromise = this.fetchSnapshot();
    }
    return await this.snapshotPromise;
  }

  private async fetchSnapshot(): Promise<Map<string, DiscoveredService[]>> {
    const receiver = await this.session.liveliness().get(
      `${LIVELINESS_PREFIX}/${this.rosDomainId}/**/${SERVICE_SERVER_KIND}/**`,
    );
    if (!receiver) {
      throw new Error("liveliness query returned no receiver");
    }

    const discovered = new Map<string, DiscoveredService[]>();
    for await (const item of receiver) {
      const result = (item as Reply).result();
      if (!(result instanceof Sample)) {
        continue;
      }
      const tokenKeyExpr = result.keyexpr().toString();
      const parsed = parseLivelinessToken(tokenKeyExpr);
      if (parsed === null || parsed.domainId !== this.rosDomainId) {
        continue;
      }
      if (parsed.entityKind !== SERVICE_SERVER_KIND || !parsed.qualifiedName.startsWith("/")) {
        continue;
      }

      const service: DiscoveredService = {
        rosName: parsed.qualifiedName,
        nodeName: parsed.nodeName,
        namespace: canonicalNamespace(parsed.namespace),
        fullNodeName: fullNodeName(parsed.namespace, parsed.nodeName),
        keyExpr: buildServiceKeyExpr({
          domainId: parsed.domainId,
          rosName: parsed.qualifiedName,
          ddsTypeName: parsed.typeName,
          typeHash: parsed.typeHash,
        }),
        tokenKeyExpr,
        typeName: parsed.typeName,
        typeHash: parsed.typeHash,
      };

      const matches = discovered.get(service.rosName) ?? [];
      matches.push(service);
      discovered.set(service.rosName, matches);
    }

    for (const matches of discovered.values()) {
      matches.sort((left, right) => left.fullNodeName.localeCompare(right.fullNodeName));
    }

    return discovered;
  }
}
