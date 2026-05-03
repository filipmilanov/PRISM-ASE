import { FsdsContract, TopicContract, topicContract } from "./keyexpr.ts";

export async function loadContract(path = "config/contract.fsds.json"): Promise<FsdsContract> {
  const parsed = JSON.parse(await Deno.readTextFile(path)) as FsdsContract;
  if (!Number.isInteger(parsed.rosDomainId) || parsed.rosDomainId < 0) {
    throw new Error(`invalid rosDomainId in ${path}`);
  }
  for (const topic of Object.keys(parsed.topics)) {
    topicContract(parsed, topic);
  }
  return parsed;
}

export async function loadTopicContract(topic: string): Promise<TopicContract> {
  return topicContract(await loadContract(), topic);
}
