import { validateInboundMessage, type TabActivityEvent, type WebSocketStatus } from "@drift-catcher/shared";
import { WebSocketServer, type WebSocket } from "ws";

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface TabActivityServerOptions {
  port: number;
  host: string;
  onEvent: (event: TabActivityEvent) => void;
  onStatus?: (status: WebSocketStatus, error?: string | null) => void;
  logger?: Logger;
}

export interface TabActivityServer {
  start(): Promise<void>;
  stop(): Promise<void>;
  port(): number;
}

const defaultLogger: Logger = {
  info: console.info,
  warn: console.warn,
  error: console.error
};

export function createTabActivityServer(options: TabActivityServerOptions): TabActivityServer {
  let server: WebSocketServer | null = null;
  let startPromise: Promise<void> | null = null;
  const clients = new Set<WebSocket>();
  const logger = options.logger ?? defaultLogger;

  function currentPort() {
    const address = server?.address();
    if (typeof address === "object" && address !== null) return address.port;
    return options.port;
  }

  return {
    start() {
      if (startPromise) return startPromise;

      const activeServer = new WebSocketServer({ port: options.port, host: options.host });
      server = activeServer;
      startPromise = new Promise((resolve, reject) => {
        activeServer.once("listening", () => {
          options.onStatus?.("listening", null);
          logger.info(`Tab activity server listening on ${options.host}:${currentPort()}`);
          resolve();
        });

        activeServer.once("error", (error) => {
          if (server === activeServer) {
            server = null;
            startPromise = null;
          }
          options.onStatus?.("error", error.message);
          reject(error);
        });

        activeServer.on("connection", (socket) => {
          clients.add(socket);
          options.onStatus?.("connected", null);
          socket.send(JSON.stringify({ type: "server_status", payload: { listening: true } }));

          socket.on("message", (raw) => {
            let parsed: unknown;
            try {
              parsed = JSON.parse(raw.toString());
            } catch {
              logger.warn("Dropped malformed WebSocket message: invalid JSON");
              return;
            }

            const result = validateInboundMessage(parsed);
            if (!result.ok) {
              logger.warn(`Dropped malformed WebSocket message: ${result.error}`);
              return;
            }

            options.onEvent(result.value.payload);
          });

          socket.on("close", () => {
            clients.delete(socket);
            if (clients.size === 0) options.onStatus?.("disconnected", null);
          });
        });
      });

      return startPromise;
    },
    stop() {
      return new Promise((resolve, reject) => {
        if (!server) {
          resolve();
          return;
        }
        const activeServer = server;
        server = null;
        startPromise = null;
        for (const client of clients) client.terminate();
        activeServer.close((error) => {
          clients.clear();
          if (error) reject(error);
          else resolve();
        });
      });
    },
    port() {
      return currentPort();
    }
  };
}
