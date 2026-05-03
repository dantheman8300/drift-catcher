import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { createTabActivityServer, type TabActivityServer } from "./tabActivityServer";

let server: TabActivityServer | null = null;
let clients: WebSocket[] = [];

afterEach(async () => {
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) client.close();
  }
  clients = [];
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

function connect(port: number): Promise<WebSocket> {
  const client = new WebSocket(`ws://127.0.0.1:${port}`);
  clients.push(client);
  return waitForOpen(client).then(() => client);
}

function timeout<T>(ms: number, value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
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

    const client = await connect(server.port());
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

    const client = await connect(server.port());
    client.send(JSON.stringify({ type: "tab_activity", payload: { url: "bad" } }));

    await waitForAssertion(() => expect(logger.warn).toHaveBeenCalled());
    expect(onEvent).not.toHaveBeenCalled();
    client.close();
  });

  it("stops when a client is still connected", async () => {
    const onEvent = vi.fn();
    server = createTabActivityServer({ port: 0, host: "127.0.0.1", onEvent });
    await server.start();

    await connect(server.port());
    const result = await Promise.race([server.stop().then(() => "stopped"), timeout(250, "timed out")]);
    server = null;

    expect(result).toBe("stopped");
  });

  it("does not replace the active server on repeated start", async () => {
    const onEvent = vi.fn();
    server = createTabActivityServer({ port: 0, host: "127.0.0.1", onEvent });
    await server.start();
    const firstPort = server.port();

    await server.start();

    expect(server.port()).toBe(firstPort);
  });

  it("reports disconnected only after the final client closes", async () => {
    const onEvent = vi.fn();
    const onStatus = vi.fn();
    server = createTabActivityServer({ port: 0, host: "127.0.0.1", onEvent, onStatus });
    await server.start();

    const firstClient = await connect(server.port());
    const secondClient = await connect(server.port());

    firstClient.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onStatus).not.toHaveBeenCalledWith("disconnected", null);

    secondClient.close();
    await waitForAssertion(() => expect(onStatus).toHaveBeenCalledWith("disconnected", null));
  });
});
