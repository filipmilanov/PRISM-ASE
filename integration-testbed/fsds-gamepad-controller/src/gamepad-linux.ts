export const JS_EVENT_BUTTON = 0x01;
export const JS_EVENT_AXIS = 0x02;
export const JS_EVENT_INIT = 0x80;
export const JS_EVENT_SIZE = 8;

export type JoystickEvent = {
  time: number;
  value: number;
  type: number;
  number: number;
  init: boolean;
  kind: "axis" | "button" | "unknown";
};

export type JoystickState = {
  axes: Map<number, number>;
  buttons: Map<number, boolean>;
  lastEventAt: number;
  eventCount: number;
};

export function emptyJoystickState(now = Date.now()): JoystickState {
  return {
    axes: new Map(),
    buttons: new Map(),
    lastEventAt: now,
    eventCount: 0,
  };
}

export function parseJoystickEvent(bytes: Uint8Array): JoystickEvent {
  if (bytes.byteLength !== JS_EVENT_SIZE) {
    throw new Error(`joystick event must be ${JS_EVENT_SIZE} bytes, got ${bytes.byteLength}`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rawType = view.getUint8(6);
  const baseType = rawType & ~JS_EVENT_INIT;
  const kind = baseType === JS_EVENT_AXIS
    ? "axis"
    : baseType === JS_EVENT_BUTTON
    ? "button"
    : "unknown";
  return {
    time: view.getUint32(0, true),
    value: view.getInt16(4, true),
    type: baseType,
    number: view.getUint8(7),
    init: (rawType & JS_EVENT_INIT) !== 0,
    kind,
  };
}

export function encodeJoystickEvent(event: {
  time?: number;
  value: number;
  type: number;
  number: number;
  init?: boolean;
}): Uint8Array {
  const out = new Uint8Array(JS_EVENT_SIZE);
  const view = new DataView(out.buffer);
  view.setUint32(0, event.time ?? 0, true);
  view.setInt16(4, event.value, true);
  view.setUint8(6, event.type | (event.init ? JS_EVENT_INIT : 0));
  view.setUint8(7, event.number);
  return out;
}

export function applyJoystickEvent(
  state: JoystickState,
  event: JoystickEvent,
  now = Date.now(),
): JoystickState {
  if (event.kind === "axis") state.axes.set(event.number, event.value);
  if (event.kind === "button") state.buttons.set(event.number, event.value !== 0);
  state.lastEventAt = now;
  state.eventCount++;
  return state;
}

export async function* readJoystickEvents(path: string): AsyncGenerator<JoystickEvent> {
  const file = await Deno.open(path, { read: true });
  const buffer = new Uint8Array(JS_EVENT_SIZE);
  try {
    while (true) {
      let offset = 0;
      while (offset < JS_EVENT_SIZE) {
        const n = await file.read(buffer.subarray(offset));
        if (n === null) return;
        offset += n;
      }
      yield parseJoystickEvent(buffer.slice());
    }
  } finally {
    file.close();
  }
}

export async function probeJoystick(path: string): Promise<{ axes: number; buttons: number }> {
  const info = await Deno.stat(path);
  if (!info.isFile && !info.isCharDevice) {
    throw new Error(`${path} is not a joystick character device or fixture file`);
  }
  const state = emptyJoystickState();
  let count = 0;
  for await (const event of readJoystickEvents(path)) {
    applyJoystickEvent(state, event);
    count++;
    if (count >= 32 || (!event.init && count > 0)) break;
  }
  return {
    axes: state.axes.size,
    buttons: state.buttons.size,
  };
}
