import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { createTabActivityServer, type TabActivityServer } from "./tabActivityServer";

let server: TabActivityServer | null = null;

afterEach(async () => {
  if (server) await server.stop();
  server = null;
});

const validMessage = {
  type: "tab_activity",
  payload: {
    id: "evt-1",
    activity: "activated",
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/flexbox",
    title: "Basic concepts of flexbox - CSS",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  }
};

function waitForOpen(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
}

async function waitForAssertion(assertion: () => void): Promise<void> {
  const startedAt = Date.now();
  let lastError: unknown;
  while (Date.now() - startedAt < 500) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  throw lastError;
}

describe("createTabActivityServer", () => {
  it("ingests valid tab activity messages", async () => {
    const onEvent = vi.fn();
    server = createTabActivityServer({ port: 0, host: "127.0.0.1", onEvent });
    await server.start();

    const client = new WebSocket(`ws://127.0.0.1:${server.port()}`);
    await waitForOpen(client);
    client.send(JSON.stringify(validMessage));
    await waitForAssertion(() => expect(onEvent).toHaveBeenCalledTimes(1));

    expect(onEvent).toHaveBeenCalledWith(validMessage.payload);
    client.close();
  });

  it("drops malformed messages", async () => {
    const onEvent = vi.fn();
    const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
    server = createTabActivityServer({ port: 0, host: "127.0.0.1", onEvent, logger });
    await server.start();

    const client = new WebSocket(`ws://127.0.0.1:${server.port()}`);
    await waitForOpen(client);
    client.send(JSON.stringify({ type: "tab_activity", payload: { url: "bad" } }));

    await waitForAssertion(() => expect(logger.warn).toHaveBeenCalled());
    expect(onEvent).not.toHaveBeenCalled();
    client.close();
  });
});
