import type { TabActivityMessage } from "@drift-catcher/shared";

export type ExtensionConnectionStatus = "connected" | "disconnected" | "connecting";

export interface SocketClientOptions {
  url: string;
  onStatus?: (status: ExtensionConnectionStatus) => void;
}

const RECONNECT_DELAY_MS = 1500;

export class LocalSocketClient {
  private socket: WebSocket | null = null;
  private pendingMessage: TabActivityMessage | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: SocketClientOptions) {}

  connect(): void {
    if (this.socket?.readyState === WebSocket.OPEN || this.socket?.readyState === WebSocket.CONNECTING) {
      return;
    }

    this.clearReconnectTimer();
    this.emitStatus("connecting");

    let nextSocket: WebSocket;
    try {
      nextSocket = new WebSocket(this.options.url);
    } catch {
      this.emitStatus("disconnected");
      this.scheduleReconnect();
      return;
    }

    this.socket = nextSocket;

    nextSocket.addEventListener("open", () => {
      if (this.socket !== nextSocket) return;
      this.emitStatus("connected");
      this.flushPendingMessage(nextSocket);
    });

    nextSocket.addEventListener("close", () => {
      this.handleDisconnect(nextSocket);
    });

    nextSocket.addEventListener("error", () => {
      this.handleDisconnect(nextSocket);
      nextSocket.close();
    });
  }

  send(message: TabActivityMessage): void {
    this.connect();

    if (this.socket?.readyState !== WebSocket.OPEN) {
      this.pendingMessage = message;
      return;
    }

    this.socket.send(JSON.stringify(message));
  }

  private flushPendingMessage(socket: WebSocket): void {
    if (this.socket !== socket || socket.readyState !== WebSocket.OPEN || this.pendingMessage === null) {
      return;
    }

    const message = this.pendingMessage;
    this.pendingMessage = null;
    socket.send(JSON.stringify(message));
  }

  private handleDisconnect(socket: WebSocket): void {
    if (this.socket !== socket) return;

    this.socket = null;
    this.emitStatus("disconnected");
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, RECONNECT_DELAY_MS);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer === null) return;

    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private emitStatus(status: ExtensionConnectionStatus): void {
    this.options.onStatus?.(status);
  }
}
