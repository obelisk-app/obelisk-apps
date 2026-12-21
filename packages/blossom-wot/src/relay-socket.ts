import WebSocket from 'ws';

/** Keep a listener during the one-tick gap between a cancelled handshake and
 * ws emitting its cancellation error. nostr-tools rejects the query and removes
 * socket.onerror synchronously when the connection deadline expires. */
export class RelaySocket extends WebSocket {
  override close(code?: number, reason?: string | Buffer): void {
    if (this.readyState === WebSocket.CONNECTING) {
      this.once('error', () => { /* The pool already reports the failed connection. */ });
    }
    super.close(code, reason);
  }
}
