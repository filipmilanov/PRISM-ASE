export type KeyExprInputs = {
  domainId: number;
  rosName: string;
  ddsTypeName: string;
  typeHash: string;
};

function normalizeRosName(rosName: string): string {
  if (!rosName.startsWith("/")) {
    throw new Error(`ROS name must start with '/': ${rosName}`);
  }
  return rosName.slice(1);
}

function assertTypeHash(typeHash: string): void {
  if (!/^RIHS01_[0-9a-f]{64}$/.test(typeHash)) {
    throw new Error(`type hash must match RIHS01_<64 hex chars>: ${typeHash}`);
  }
}

export function buildTopicKeyExpr(inputs: KeyExprInputs): string {
  assertTypeHash(inputs.typeHash);
  return `${inputs.domainId}/${normalizeRosName(inputs.rosName)}/${inputs.ddsTypeName}/${inputs.typeHash}`;
}

export function buildServiceKeyExpr(inputs: KeyExprInputs): string {
  assertTypeHash(inputs.typeHash);
  return `${inputs.domainId}/${normalizeRosName(inputs.rosName)}/${inputs.ddsTypeName}/${inputs.typeHash}`;
}

export function ddsTypeNameFromRosType(rosType: string, kind: "msg" | "srv"): string {
  const parts = rosType.split("/");
  if (parts.length !== 2) {
    throw new Error(`expected '<package>/<Type>', got: ${rosType}`);
  }
  const [pkg, type] = parts;
  return `${pkg}::${kind}::dds_::${type}_`;
}
