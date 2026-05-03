import type { SceneSnapshot } from "../domain/sceneState";

type Props = {
  snapshot: SceneSnapshot;
};

export function TelemetryCards({ snapshot }: Props) {
  const car = snapshot.car;
  return (
    <section className="panel">
      <h2>Telemetry</h2>
      <div className="telemetry-grid">
        <Metric label="speed" value={formatNumber(car?.speedMps)} unit="m/s" />
        <Metric label="yaw" value={formatNumber(car?.yaw)} unit="rad" />
        <Metric label="yaw rate" value={formatNumber(car?.yawRateRadS)} unit="rad/s" />
        <Metric label="steering" value={formatNumber(car?.steeringAngleRad)} unit="rad" />
        <Metric label="x position" value={formatNumber(car?.x)} unit="m" />
        <Metric label="y position" value={formatNumber(car?.y)} unit="m" />
        <Metric label="cones" value={String(snapshot.cones.length)} unit="" />
        <Metric label="centerline" value={String(snapshot.centerline.length)} unit="pts" />
      </div>
      <dl className="metric-list">
        <div>
          <dt>ROS stamp</dt>
          <dd>{car?.stampLabel ?? "n/a"}</dd>
        </div>
      </dl>
    </section>
  );
}

function Metric({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{unit}</small>
    </div>
  );
}

function formatNumber(value: number | undefined): string {
  return value === undefined ? "n/a" : value.toFixed(2);
}
