import { Config, Session } from "@eclipse-zenoh/zenoh-ts";

export const DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS = 30000;

export async function openSession(routerUrl: string): Promise<Session> {
  const locator = routerUrl.replace(/^ws:\/\//, "ws/").replace(/^wss:\/\//, "wss/");
  return await Session.open(new Config(locator, DEFAULT_REMOTE_API_RESPONSE_TIMEOUT_MS));
}
