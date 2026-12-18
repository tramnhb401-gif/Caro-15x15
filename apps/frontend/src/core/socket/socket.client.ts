export type SocketStatus = 'disconnected' | 'connecting' | 'connected';
type EventHandler = (payload: unknown) => void;

export interface SocketClient {
  connect: (url: string, token?: string) => void;
  disconnect: () => void;
  send: (event: string, payload: unknown) => void;
  on: (event: string, handler: EventHandler) => () => void;
  getStatus: () => SocketStatus;
}

export function createSocketClient(): SocketClient {
  let socket: WebSocket | null = null;
  let status: SocketStatus = 'disconnected';
  let manualClose = false;
  let retryAttempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let lastUrl = '';
  let lastToken: string | undefined;
  const listeners = new Map<string, Set<EventHandler>>();

  const scheduleReconnect = () => {
    if (manualClose || !lastUrl) return;
    const delay = Math.min(1000 * 2 ** retryAttempt, 30_000);
    retryAttempt += 1;
    retryTimer = setTimeout(() => client.connect(lastUrl, lastToken), delay);
  };

  const client: SocketClient = {
    connect(url: string, token?: string) {
      if (socket && (status === 'connected' || status === 'connecting')) return;
      manualClose = false;
      lastUrl = url;
      lastToken = token;
      status = 'connecting';

      // Token gửi qua message đầu tiên, không đặt trên URL để khỏi lọt vào log/proxy
      const ws = new WebSocket(url);
      socket = ws;

      ws.onopen = () => {
        status = 'connected';
        retryAttempt = 0;
        if (token) ws.send(JSON.stringify({ event: 'auth', payload: { token } }));
      };
      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as { event?: string; payload?: unknown };
          if (!parsed.event) return;
          listeners.get(parsed.event)?.forEach((fn) => fn(parsed.payload));
        } catch {
          // bỏ qua gói tin không đúng JSON
        }
      };
      ws.onclose = (evt) => {
        if (evt.code === 4401) manualClose = true; // token bị từ chối: không retry vô hạn
        status = 'disconnected';
        socket = null;
        scheduleReconnect();
      };
      ws.onerror = () => {
        socket?.close();
      };
    },

    disconnect() {
      manualClose = true;
      if (retryTimer) clearTimeout(retryTimer);
      socket?.close();
      socket = null;
      status = 'disconnected';
    },

    send(event: string, payload: unknown) {
      if (!socket || status !== 'connected') return;
      socket.send(JSON.stringify({ event, payload }));
    },

    on(event: string, handler: EventHandler) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler);
      return () => listeners.get(event)?.delete(handler);
    },

    getStatus: () => status,
  };

  return client;
}

export function resolveWsUrl(): string | null {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!apiUrl) return null;
  if (apiUrl === '/' && typeof window !== 'undefined') {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }
  const normalized = apiUrl.replace(/\/+$/, '');
  if (normalized.startsWith('https://')) return `${normalized.replace('https://', 'wss://')}/ws`;
  if (normalized.startsWith('http://')) return `${normalized.replace('http://', 'ws://')}/ws`;
  return null;
}

export const socketClient = createSocketClient();