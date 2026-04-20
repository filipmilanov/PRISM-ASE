import { App } from "./app.ts";
import { loadBrowserContract } from "./browser-contract.ts";
import { LiveStream } from "./live-stream.ts";
import { VelocityControl } from "./velocity-control.ts";
import { zenohUrlFromLocation } from "./zenoh-url.ts";

const root = document.getElementById("app");
if (!(root instanceof HTMLElement)) {
  throw new Error("expected #app root element");
}

const routerUrl = zenohUrlFromLocation(window.location);
const app = new App(root, routerUrl);

const contract = await loadBrowserContract();
const stream = new LiveStream(routerUrl, contract, {
  onStatus: (state, message) => {
    app.setRouterUrl(routerUrl);
    app.setStatus(state, message);
  },
  onCones: (cones) => {
    app.setCones(cones);
  },
  onPath: (path) => {
    app.setPath(path);
  },
  onCar: (car) => {
    app.setCar(car);
  },
});
const velocityControl = new VelocityControl(app, stream, contract);

try {
  await stream.start();
  await velocityControl.refresh();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  app.setStatus("error", `Failed to start browser Zenoh stream: ${message}`);
  app.setVelocityControlMessage(`Velocity control unavailable: ${message}`, "error");
}

window.addEventListener("beforeunload", () => {
  void stream.stop();
}, { once: true });
