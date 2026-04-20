import { TrackViewD3 } from "./render/track-view-d3.ts";
import type { CarDatum, ConeDatum, ConnectionState, Point2D } from "./types.ts";

export class App {
  private readonly trackView: TrackViewD3;
  private readonly statusBadge: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly routerUrl: HTMLElement;
  private readonly coneCount: HTMLElement;
  private readonly pathCount: HTMLElement;
  private readonly speedValue: HTMLElement;
  private readonly stampValue: HTMLElement;
  private cones: ConeDatum[] = [];
  private path: Point2D[] = [];

  constructor(root: HTMLElement, initialRouterUrl: string) {
    root.innerHTML = `
      <main class="viewer-shell">
        <header class="viewer-header">
          <div>
            <p class="eyebrow">PRISM Integration Testbed</p>
            <h1>Live Track Viewer</h1>
          </div>
          <div class="status-card">
            <span class="status-badge status-connecting">Connecting</span>
            <p class="status-text">Preparing browser session...</p>
            <p class="router-url"></p>
          </div>
        </header>
        <section class="stats-row">
          <article>
            <span class="label">Cones</span>
            <strong class="cone-count">0</strong>
          </article>
          <article>
            <span class="label">Path Samples</span>
            <strong class="path-count">0</strong>
          </article>
          <article>
            <span class="label">Speed</span>
            <strong class="speed-value">0.0 m/s</strong>
          </article>
          <article>
            <span class="label">Latest Stamp</span>
            <strong class="stamp-value">-</strong>
          </article>
        </section>
        <section class="track-frame">
          <div class="track-root"></div>
        </section>
      </main>
    `;

    this.trackView = new TrackViewD3(requireElement(root, ".track-root"));
    this.statusBadge = requireElement(root, ".status-badge");
    this.statusText = requireElement(root, ".status-text");
    this.routerUrl = requireElement(root, ".router-url");
    this.coneCount = requireElement(root, ".cone-count");
    this.pathCount = requireElement(root, ".path-count");
    this.speedValue = requireElement(root, ".speed-value");
    this.stampValue = requireElement(root, ".stamp-value");
    this.routerUrl.textContent = initialRouterUrl;
  }

  setStatus(state: ConnectionState, message: string): void {
    this.statusBadge.className = `status-badge status-${state}`;
    this.statusBadge.textContent = stateLabel(state);
    this.statusText.textContent = message;
  }

  setRouterUrl(routerUrl: string): void {
    this.routerUrl.textContent = routerUrl;
  }

  setCones(cones: ConeDatum[]): void {
    this.cones = cones;
    this.coneCount.textContent = String(cones.length);
    this.trackView.setTrack(this.cones, this.path);
  }

  setPath(path: Point2D[]): void {
    this.path = path;
    this.pathCount.textContent = String(path.length);
    this.trackView.setTrack(this.cones, this.path);
  }

  setCar(car: CarDatum): void {
    this.speedValue.textContent = `${car.speed.toFixed(1)} m/s`;
    this.stampValue.textContent = car.stampLabel;
    this.trackView.setCar(car);
  }
}

function requireElement(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`expected HTMLElement for selector '${selector}'`);
  }
  return element;
}

function stateLabel(state: ConnectionState): string {
  switch (state) {
    case "connecting":
      return "Connecting";
    case "live":
      return "Live";
    case "error":
      return "Error";
  }
}
