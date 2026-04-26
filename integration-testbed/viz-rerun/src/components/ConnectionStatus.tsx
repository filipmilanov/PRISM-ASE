import type { SceneSnapshot } from "../domain/sceneState";
import type { RerunSinkStatus } from "../rerun/RerunSink";

type Props = {
  snapshot: SceneSnapshot;
  rerunStatus: RerunSinkStatus;
};

export function ConnectionStatus({ snapshot, rerunStatus }: Props) {
  return (
    <section className="panel">
      <h2>Status</h2>
      <dl className="metric-list">
        <div>
          <dt>Zenoh</dt>
          <dd>{snapshot.connection.state}</dd>
        </div>
        <div>
          <dt>Rerun</dt>
          <dd>{rerunStatus.state}</dd>
        </div>
      </dl>
      <p className="status-message">{snapshot.connection.message}</p>
      <p className="status-message">{rerunStatus.message}</p>
    </section>
  );
}
