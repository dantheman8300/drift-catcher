import type { TabActivityMessage } from "@drift-catcher/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalSocketClient } from "./socketClient";

type FakeEventType = "open" | "close" | "error";
type FakeListener = () => void;

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];

  private readonly listeners = new Map<FakeEventType, FakeListener[]>();

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: FakeEventType, listener: FakeListener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(message: string): void {
    this.sent.push(message);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatch("close");
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.dispatch("open");
  }

  fail(): void {
    this.dispatch("error");
  }

  closeFromServer(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatch("close");
  }

  private dispatch(type: FakeEventType): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener();
    }
  }
}

const messageA: TabActivityMessage = {
  type: "tab_activity",
  payload: {
    id: "tab-1-1770000000000-activated",
    activity: "activated",
    url: "https://example.com/a",
    title: "A",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1",
    },
  },
};

const messageB: TabActivityMessage = {
  type: "tab_activity",
  payload: {
    id: "tab-2-1770000000001-updated",
    activity: "updated",
    url: "https://example.com/b",
    title: "B",
    occurredAt: "2026-05-03T16:00:01.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1",
    },
  },
};

const originalWebSocket = globalThis.WebSocket;

describe("LocalSocketClient", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket;
    vi.useRealTimers();
  });

  it("queues a message sent while connecting and flushes it when the socket opens", () => {
    const client = new LocalSocketClient({ url: "ws://127.0.0.1:3801" });

    client.send(messageA);

    const socket = FakeWebSocket.instances[0];
    expect(socket.sent).toEqual([]);

    socket.open();

    expect(socket.sent).toEqual([JSON.stringify(messageA)]);
  });

  it("ignores stale socket open and close callbacks after reconnecting with a newer socket", () => {
    const statuses: string[] = [];
    const client = new LocalSocketClient({
      url: "ws://127.0.0.1:3801",
      onStatus: (status) => statuses.push(status),
    });

    client.send(messageA);
    const staleSocket = FakeWebSocket.instances[0];

    staleSocket.closeFromServer();
    vi.advanceTimersByTime(1500);
    client.send(messageB);
    const currentSocket = FakeWebSocket.instances[1];

    staleSocket.open();
    staleSocket.closeFromServer();
    currentSocket.open();

    expect(staleSocket.sent).toEqual([]);
    expect(currentSocket.sent).toEqual([JSON.stringify(messageB)]);
    expect(statuses).toEqual(["connecting", "disconnected", "connecting", "connected"]);
  });

  it("handles error followed by close with one disconnected status and one reconnect timer", () => {
    const statuses: string[] = [];
    const client = new LocalSocketClient({
      url: "ws://127.0.0.1:3801",
      onStatus: (status) => statuses.push(status),
    });

    client.connect();
    const socket = FakeWebSocket.instances[0];

    socket.fail();

    expect(statuses).toEqual(["connecting", "disconnected"]);
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(1500);

    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(statuses).toEqual(["connecting", "disconnected", "connecting"]);
  });
});
