import { Config, Sample, Session } from "@eclipse-zenoh/zenoh-ts";

const DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS = 30000;

export function locatorFromUrl(routerUrl: string): string {
  return routerUrl.replace(/^ws:\/\//, "ws/").replace(/^wss:\/\//, "wss/");
}

export async function openSession(routerUrl: string): Promise<Session> {
  return await Session.open(
    new Config(locatorFromUrl(routerUrl), DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS),
  );
}

export async function probeZenoh(routerUrl: string): Promise<void> {
  const session = await openSession(routerUrl);
  const key = `fsds/gamepad/probe/${crypto.randomUUID()}`;
  let resolved = false;
  const done = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("probe timeout")), 5000);
    session.declareSubscriber(key, {
      handler: (sample: Sample) => {
        const text = sample.payload().toString();
        if (text === "ready") {
          resolved = true;
          clearTimeout(timer);
          resolve();
        }
      },
    }).then(async (sub) => {
      try {
        await session.put(key, "ready");
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      } finally {
        if (resolved) await sub.undeclare();
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  try {
    await done;
  } finally {
    await session.close();
  }
}
