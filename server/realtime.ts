import { Server as SocketIOServer } from 'socket.io';
import type { Server as HttpServer } from 'node:http';

/**
 * Pushes a notification to connected checkout sessions whenever an admin
 * publishes a new or updated promo rule, so an in-progress checkout can
 * prompt the shopper to recalculate instead of applying a stale discount —
 * the same live-invalidation pattern feature-flag platforms use.
 */
export class RealtimeGateway {
  private readonly io: SocketIOServer;

  constructor(httpServer: HttpServer) {
    this.io = new SocketIOServer(httpServer, {
      cors: { origin: '*' },
    });
  }

  broadcastRulesUpdated(): void {
    this.io.emit('rules:updated');
  }
}
