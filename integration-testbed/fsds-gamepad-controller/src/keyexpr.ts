export type TopicContract = {
  rosType: string;
  schemaName: string;
  ddsTypeName: string;
  typeHash: string;
  zenohKeyExpr: string;
};

export type FsdsContract = {
  rosDomainId: number;
  topics: Record<string, TopicContract>;
};

export function normalizeRosName(rosName: string): string {
  if (!rosName.startsWith("/")) throw new Error(`ROS name must start with '/': ${rosName}`);
  return rosName.slice(1);
}

export function assertTypeHash(typeHash: string): void {
  if (!/^RIHS01_[0-9a-f]{64}$/.test(typeHash)) {
    throw new Error(`type hash must match RIHS01_<64 hex chars>: ${typeHash}`);
  }
}

export function buildTopicKeyExpr(inputs: {
  domainId: number;
  rosName: string;
  ddsTypeName: string;
  typeHash: string;
}): string {
  assertTypeHash(inputs.typeHash);
  return `${inputs.domainId}/${
    normalizeRosName(inputs.rosName)
  }/${inputs.ddsTypeName}/${inputs.typeHash}`;
}

export function ddsTypeNameFromRosType(rosType: string): string {
  const parts = rosType.split("/");
  if (parts.length !== 2) throw new Error(`expected '<package>/<Type>', got: ${rosType}`);
  const [pkg, type] = parts;
  if (!pkg || !type) throw new Error(`expected '<package>/<Type>', got: ${rosType}`);
  return `${pkg}::msg::dds_::${type}_`;
}

export function topicContract(contract: FsdsContract, topic: string): TopicContract {
  const t = contract.topics[topic];
  if (!t) throw new Error(`contract missing topic '${topic}'`);
  assertTypeHash(t.typeHash);
  const expected = buildTopicKeyExpr({
    domainId: contract.rosDomainId,
    rosName: topic,
    ddsTypeName: t.ddsTypeName,
    typeHash: t.typeHash,
  });
  if (t.zenohKeyExpr !== expected) {
    throw new Error(
      `contract key expression mismatch: expected ${expected}, got ${t.zenohKeyExpr}`,
    );
  }
  return t;
}
