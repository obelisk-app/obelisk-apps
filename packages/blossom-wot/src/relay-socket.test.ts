import { once } from 'node:events';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { SimplePool, useWebSocketImplementation } from 'nostr-tools/pool';
import { expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import { RelaySocket } from './relay-socket.js';

it('survives a cancelled handshake and can still use a healthy relay', async () => {
  const clients = new Set<Socket>();
  const stalled = createServer(socket => {
    clients.add(socket);
    socket.on('close', () => clients.delete(socket));
    socket.resume(); // Accept TCP without completing the WebSocket upgrade.
  });
  stalled.listen(0, '127.0.0.1');
  await once(stalled, 'listening');
  const healthy = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await once(healthy, 'listening');
  const url = (s: typeof stalled | WebSocketServer) => `ws://127.0.0.1:${(s.address() as AddressInfo).port}`;
  useWebSocketImplementation(RelaySocket);
  const pool = new SimplePool();
  try {
    await expect(pool.ensureRelay(url(stalled), { connectionTimeout: 150 })).rejects.toBe('connection timed out');
    const relay = await pool.ensureRelay(url(healthy), { connectionTimeout: 1500 });
    expect(relay.connected).toBe(true);
  } finally {
    pool.destroy();
    for (const socket of clients) socket.destroy();
    for (const socket of healthy.clients) socket.terminate();
    stalled.close();
    healthy.close();
  }
});
