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
  private readonly velocityCurrentValue: HTMLElement;
  private readonly velocityRangeValue: HTMLElement;
  private readonly velocityMessage: HTMLElement;
  private readonly velocityInput: HTMLInputElement;
  private readonly authTokenInput: HTMLInputElement;
  private readonly refreshButton: HTMLButtonElement;
  private readonly applyButton: HTMLButtonElement;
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
        <section class="control-grid">
          <article class="control-card">
            <div class="control-copy">
              <p class="eyebrow">Adapter Service Check</p>
              <h2>velocity_desired</h2>
              <p class="control-body">
                Read and update the mock controller velocity through
                <code>/prism/adapter/get_parameters</code> and
                <code>/prism/adapter/set_parameters</code>.
              </p>
            </div>
            <div class="control-meta">
              <p><span class="label">Current Value</span><strong class="velocity-current-value">-</strong></p>
              <p><span class="label">Allowed Range</span><strong class="velocity-range-value">-</strong></p>
            </div>
            <label class="control-field">
              <span>Auth token</span>
              <input class="auth-token-input" type="password" placeholder="Leave blank in debug mode" />
            </label>
            <label class="control-field">
              <span>Desired velocity [m/s]</span>
              <input class="velocity-input" type="number" min="0" step="0.1" placeholder="3.0" />
            </label>
            <div class="control-actions">
              <button class="control-button control-button-secondary refresh-button" type="button">Refresh</button>
              <button class="control-button apply-button" type="button">Apply</button>
            </div>
            <p class="control-message control-message-info">
              Load the current adapter state, then change the velocity and watch the live speed value above.
            </p>
          </article>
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
    this.velocityCurrentValue = requireElement(root, ".velocity-current-value");
    this.velocityRangeValue = requireElement(root, ".velocity-range-value");
    this.velocityMessage = requireElement(root, ".control-message");
    this.velocityInput = requireInput(root, ".velocity-input");
    this.authTokenInput = requireInput(root, ".auth-token-input");
    this.refreshButton = requireButton(root, ".refresh-button");
    this.applyButton = requireButton(root, ".apply-button");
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

  bindVelocityControls(handlers: {
    onRefresh: () => void | Promise<void>;
    onApply: (value: string) => void | Promise<void>;
  }): void {
    this.refreshButton.addEventListener("click", () => {
      void handlers.onRefresh();
    });
    this.applyButton.addEventListener("click", () => {
      void handlers.onApply(this.velocityInput.value);
    });
    this.velocityInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void handlers.onApply(this.velocityInput.value);
      }
    });
  }

  getAuthToken(): string {
    return this.authTokenInput.value;
  }

  setVelocityCurrentValue(value: number | null): void {
    this.velocityCurrentValue.textContent = value === null ? "-" : `${value.toFixed(1)} m/s`;
  }

  setVelocityControlRange(minValue: number | null, maxValue: number | null): void {
    if (minValue === null || maxValue === null) {
      this.velocityRangeValue.textContent = "-";
      this.velocityInput.removeAttribute("min");
      this.velocityInput.removeAttribute("max");
      return;
    }
    this.velocityRangeValue.textContent = `${minValue.toFixed(1)}-${maxValue.toFixed(1)} m/s`;
    this.velocityInput.min = String(minValue);
    this.velocityInput.max = String(maxValue);
  }

  setVelocityControlValue(value: number | null): void {
    this.velocityInput.value = value === null ? "" : value.toFixed(1);
  }

  setVelocityControlBusy(busy: boolean): void {
    this.refreshButton.disabled = busy;
    this.applyButton.disabled = busy;
    this.velocityInput.disabled = busy;
    this.authTokenInput.disabled = busy;
  }

  setVelocityControlMessage(message: string, tone: "info" | "success" | "error"): void {
    this.velocityMessage.className = `control-message control-message-${tone}`;
    this.velocityMessage.textContent = message;
  }
}

function requireElement(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`expected HTMLElement for selector '${selector}'`);
  }
  return element;
}

function requireInput(root: ParentNode, selector: string): HTMLInputElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`expected HTMLInputElement for selector '${selector}'`);
  }
  return element;
}

function requireButton(root: ParentNode, selector: string): HTMLButtonElement {
  const element = root.querySelector(selector);
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`expected HTMLButtonElement for selector '${selector}'`);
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
