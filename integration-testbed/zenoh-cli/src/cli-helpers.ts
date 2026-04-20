export const TYPE_BOOL = 1;
export const TYPE_INTEGER = 2;
export const TYPE_DOUBLE = 3;
export const TYPE_STRING = 4;

export const REASON_CODES = new Set([
  "unauthorized",
  "unknown_parameter",
  "type_mismatch",
  "out_of_range",
  "read_only",
  "backend_unavailable",
]);

import type { ProtocolContract } from "./contract.ts";

export type Pv = {
  type: number;
  bool_value: boolean;
  integer_value: bigint;
  double_value: number;
  string_value: string;
  byte_array_value: Uint8Array;
  bool_array_value: boolean[];
  integer_array_value: bigint[];
  double_array_value: number[];
  string_array_value: string[];
};

export function emptyPv(): Pv {
  return {
    type: 0,
    bool_value: false,
    integer_value: 0n,
    double_value: 0,
    string_value: "",
    byte_array_value: new Uint8Array(),
    bool_array_value: [],
    integer_array_value: [],
    double_array_value: [],
    string_array_value: [],
  };
}

export class CliError extends Error {
  constructor(readonly exitCode: number, message: string) {
    super(message);
    this.name = "CliError";
  }
}

export function jsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Uint8Array) return Array.from(value);
  return value;
}

export function normalizeTopic(t: string): string {
  if (!t) throw new CliError(2, "topic is required");
  return t.startsWith("/") ? t : `/${t}`;
}

export function domainId(): number {
  return parseInt(Deno.env.get("ROS_DOMAIN_ID") ?? "42", 10);
}

export function topicKeyExpr(rosName: string): string {
  return `${domainId()}/${rosName.slice(1)}/**`;
}

export function serviceKeyExpr(rosName: string): string {
  return `${domainId()}/${rosName.slice(1)}/**`;
}

export function coerceValue(declaredType: number, raw: string): Pv {
  const pv = emptyPv();
  pv.type = declaredType;
  switch (declaredType) {
    case TYPE_BOOL: {
      const lower = raw.toLowerCase();
      if (lower !== "true" && lower !== "false") {
        throw new CliError(2, `cannot coerce '${raw}' to bool`);
      }
      pv.bool_value = lower === "true";
      return pv;
    }
    case TYPE_INTEGER: {
      const n = Number(raw);
      if (!Number.isFinite(n) || !Number.isInteger(n)) {
        throw new CliError(2, `cannot coerce '${raw}' to integer`);
      }
      pv.integer_value = BigInt(n);
      return pv;
    }
    case TYPE_DOUBLE: {
      const n = parseFloat(raw);
      if (!Number.isFinite(n)) {
        throw new CliError(2, `cannot coerce '${raw}' to double`);
      }
      pv.double_value = n;
      return pv;
    }
    case TYPE_STRING: {
      pv.string_value = raw;
      return pv;
    }
    default:
      throw new CliError(2, `unsupported parameter type: ${declaredType}`);
  }
}

export function jsonValueOf(pv: Pv): unknown {
  switch (pv.type) {
    case TYPE_BOOL: return pv.bool_value;
    case TYPE_INTEGER: return Number(pv.integer_value);
    case TYPE_DOUBLE: return pv.double_value;
    case TYPE_STRING: return pv.string_value;
    default: return null;
  }
}

export function typeNameOf(pv: Pv): string {
  switch (pv.type) {
    case TYPE_BOOL: return "bool";
    case TYPE_INTEGER: return "integer";
    case TYPE_DOUBLE: return "double";
    case TYPE_STRING: return "string";
    default: return "unknown";
  }
}

export function reasonCodeOf(reason: string): string {
  const head = (reason.split(":")[0] ?? "").trim();
  if (REASON_CODES.has(head)) return head;
  return "rejected";
}

export function topicContractKeyForRosName(
  contract: ProtocolContract,
  rosName: string,
): string | null {
  const normalized = normalizeTopic(rosName);
  for (const key of Object.keys(contract.topics) as Array<keyof ProtocolContract["topics"]>) {
    if (contract.topics[key] === normalized) {
      return key;
    }
  }
  return null;
}

export function schemaNameForTopic(
  contract: ProtocolContract,
  rosName: string,
): string | null {
  const key = topicContractKeyForRosName(contract, rosName);
  if (!key) {
    return null;
  }
  const interfaceName = contract.interfaces.topics[key];
  if (!interfaceName) {
    return null;
  }
  return schemaRegistryNameForInterface(interfaceName);
}

export function zenohKeyExprForTopic(
  contract: ProtocolContract,
  rosName: string,
): string | null {
  const key = topicContractKeyForRosName(contract, rosName);
  if (!key) {
    return null;
  }
  return contract.zenoh.topics[key] ?? null;
}

function schemaRegistryNameForInterface(interfaceName: string): string {
  const parts = interfaceName.split("/");
  if (parts.length === 3 && (parts[1] === "msg" || parts[1] === "srv")) {
    return `${parts[0]}/${parts[2]}`;
  }
  return interfaceName;
}
