import { validateInboundMessage, type TabActivityEvent, type WebSocketStatus } from "@drift-catcher/shared";
import { WebSocketServer } from "ws";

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
  const logger = options.logger ?? defaultLogger;

  return {
    start() {
      return new Promise((resolve, reject) => {
        server = new WebSocketServer({ port: options.port, host: options.host });

        server.once("listening", () => {
          options.onStatus?.("listening", null);
          logger.info(`Tab activity server listening on ${options.host}:${this.port()}`);
          resolve();
        });

        server.once("error", (error) => {
          options.onStatus?.("error", error.message);
          reject(error);
        });

        server.on("connection", (socket) => {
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
            options.onStatus?.("disconnected", null);
          });
        });
      });
    },
    stop() {
      return new Promise((resolve, reject) => {
        if (!server) {
          resolve();
          return;
        }
        const activeServer = server;
        server = null;
        activeServer.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    },
    port() {
      const address = server?.address();
      if (typeof address === "object" && address !== null) return address.port;
      return options.port;
    }
  };
}
