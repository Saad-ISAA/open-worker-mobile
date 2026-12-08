import type { SocketFactory, SocketLike } from '@openworker-mobile/protocol';

// React Native's WebSocket takes a non-standard third argument with headers. The protocol
// package passes the Origin the server accepts (see NATIVE_WS_ORIGIN).
type RNWebSocketCtor = new (
  url: string,
  protocols?: string[],
  options?: { headers?: Record<string, string> },
) => SocketLike;

export const nativeSocketFactory: SocketFactory = (url, protocols, headers) =>
  new (WebSocket as unknown as RNWebSocketCtor)(url, protocols, { headers });
