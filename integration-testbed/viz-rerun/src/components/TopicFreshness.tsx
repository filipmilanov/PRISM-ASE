import type { SceneSnapshot, TopicName } from "../domain/sceneState";

type Props = {
  snapshot: SceneSnapshot;
  nowMs: number;
};

const TOPICS: Array<[TopicName, string]> = [
  ["cones", "/cones"],
  ["centerline", "/paths/global_path"],
  ["carstate", "/carstate"],
];

export function TopicFreshness({ snapshot, nowMs }: Props) {
  return (
    <section className="panel">
      <h2>Topics</h2>
      <dl className="metric-list">
        {TOPICS.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{formatAge(snapshot.topicFreshness[key], nowMs)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function formatAge(receivedAtMs: number | null, nowMs: number): string {
  if (receivedAtMs === null) {
    return "waiting";
  }
  return `${Math.max(0, (nowMs - receivedAtMs) / 1000).toFixed(1)}s ago`;
}
