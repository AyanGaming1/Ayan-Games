import { RATE_LIMIT_WAIT_MS, parseResponseSafe, sleep } from '../lib/http';

type EventCallback = (payload: any) => void;

interface ServerEnvelope {
  event: string;
  payload: any;
  eventId?: number;
}

class SocketClient {
  private ws: WebSocket | null = null;
  private listeners: Map<string, Set<EventCallback>> = new Map();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private isConnected: boolean = false;
  private isWsOpen: boolean = false;
  private connectionUrl: string = '';
  private clientId: string = '';
  private seenEventIds: Set<number> = new Set();
  private isPolling: boolean = false;
  private rateLimitUntil: number = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      let stored = '';
      try {
        stored = window.sessionStorage?.getItem('arcadeverse_client_id') || '';
      } catch {}

      if (!stored) {
        stored = 'c_' + Math.random().toString(36).substring(2, 10) + '_' + Date.now().toString(36);
        try {
          window.sessionStorage?.setItem('arcadeverse_client_id', stored);
        } catch {}
      }
      this.clientId = stored;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.connectionUrl = `${protocol}//${window.location.host}/ws`;
    }
  }

  public getClientId(): string {
    return this.clientId;
  }

  public isUsingWebSocket(): boolean {
    return this.isWsOpen && !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  public connect() {
    if (typeof window === 'undefined') return;

    // Ensure HTTP polling fallback is active whenever WS is not open
    if (!this.isUsingWebSocket()) {
      this.startHttpPolling();
    }

    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
      return;
    }

    try {
      if (window.WebSocket) {
        this.ws = new WebSocket(this.connectionUrl);

        this.ws.onopen = () => {
          this.isWsOpen = true;
          this.stopHttpPolling();
          this.setConnectedState(true);

          // Register clientId with server on this WebSocket connection
          this.ws?.send(JSON.stringify({ type: 'register_client', payload: { clientId: this.clientId } }));

          if (this.pingInterval) clearInterval(this.pingInterval);
          this.pingInterval = setInterval(() => {
            if (this.isUsingWebSocket()) {
              this.send('ping', {});
            }
          }, 15000);
        };

        this.ws.onmessage = (event) => {
          try {
            const data: ServerEnvelope = JSON.parse(event.data);
            if (data?.event) {
              this.dispatchEvent(data.event, data.payload, data.eventId);
            }
          } catch (e) {
            console.error('Failed to parse websocket message', e);
          }
        };

        this.ws.onclose = () => {
          this.isWsOpen = false;
          if (this.pingInterval) {
            clearInterval(this.pingInterval);
            this.pingInterval = null;
          }
          // Immediately fall back to HTTP polling so multiplayer never drops
          this.startHttpPolling();

          if (!this.reconnectTimer) {
            this.reconnectTimer = setTimeout(() => {
              this.reconnectTimer = null;
              this.connect();
            }, 5000);
          }
        };

        this.ws.onerror = () => {
          // Proxy may reject WS upgrade; HTTP fallback takes over automatically
        };
      }
    } catch {
      this.startHttpPolling();
    }
  }

  private setConnectedState(state: boolean) {
    if (this.isConnected !== state) {
      this.isConnected = state;
      this.emitLocal('_status', { connected: state });
    }
  }

  private startHttpPolling() {
    if (this.pollInterval || typeof window === 'undefined') return;

    const poll = async () => {
      if (this.isPolling || this.isUsingWebSocket()) return;
      if (Date.now() < this.rateLimitUntil) return;
      this.isPolling = true;
      try {
        const res = await fetch(`/api/socket/poll?clientId=${encodeURIComponent(this.clientId)}`, {
          cache: 'no-store',
        });
        const parsed = await parseResponseSafe(res);
        if (parsed.rateLimited) {
          this.rateLimitUntil = Date.now() + RATE_LIMIT_WAIT_MS;
          return;
        }
        if (parsed.ok && parsed.data) {
          this.setConnectedState(true);
          if (Array.isArray(parsed.data.events)) {
            parsed.data.events.forEach((item: ServerEnvelope) => {
              if (item?.event) {
                this.dispatchEvent(item.event, item.payload, item.eventId);
              }
            });
          }
        }
      } catch {
        // Transient network error
      } finally {
        this.isPolling = false;
      }
    };

    poll();
    this.pollInterval = setInterval(poll, 1500);
  }

  private stopHttpPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  private dispatchEvent(evtName: string, payload: any, eventId?: number) {
    // Only deduplicate when the server attaches a monotonic eventId.
    // Never hash payloads — legitimate repeated events (same emote, stationary sync, reset) must be delivered!
    if (typeof eventId === 'number') {
      if (this.seenEventIds.has(eventId)) return;
      this.seenEventIds.add(eventId);
      if (this.seenEventIds.size > 500) {
        const oldest = this.seenEventIds.values().next().value;
        if (typeof oldest === 'number') this.seenEventIds.delete(oldest);
      }
    }

    this.emitLocal(evtName, payload);
  }

  public send(type: string, payload: any = {}) {
    const fullPayload = {
      ...payload,
      clientId: this.clientId,
    };

    // Send over WebSocket ONLY when WS is genuinely open (no double-sends!)
    if (this.isUsingWebSocket() && this.ws) {
      try {
        this.ws.send(JSON.stringify({ type, payload: fullPayload }));
        return;
      } catch {
        this.isWsOpen = false;
        this.startHttpPolling();
      }
    }

    // Fallback: HTTP POST transport with 5-second wait on rate limit
    const sendHttp = async (allowRetry: boolean) => {
      try {
        const res = await fetch('/api/socket/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: this.clientId,
            type,
            payload: fullPayload,
          }),
        });
        const parsed = await parseResponseSafe(res);
        if (parsed.rateLimited) {
          this.rateLimitUntil = Date.now() + RATE_LIMIT_WAIT_MS;
          if (allowRetry && type !== 'ping') {
            await sleep(RATE_LIMIT_WAIT_MS);
            await sendHttp(false);
          }
          return;
        }
        if (!parsed.ok || !parsed.data) return;
        this.setConnectedState(true);
        if (Array.isArray(parsed.data.events)) {
          parsed.data.events.forEach((item: ServerEnvelope) => {
            if (item?.event) {
              this.dispatchEvent(item.event, item.payload, item.eventId);
            }
          });
        }
      } catch {
        // Transient network error
      }
    };

    void sendHttp(true);
  }

  public on(event: string, callback: EventCallback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);

    return () => {
      this.off(event, callback);
    };
  }

  public off(event: string, callback: EventCallback) {
    const list = this.listeners.get(event);
    if (list) {
      list.delete(callback);
    }
  }

  private emitLocal(event: string, payload: any) {
    const list = this.listeners.get(event);
    if (list) {
      list.forEach((cb) => {
        try {
          cb(payload);
        } catch (err) {
          console.error(`Error in event listener for ${event}:`, err);
        }
      });
    }
  }

  public getStatus() {
    return this.isConnected;
  }
}

export const socket = new SocketClient();
