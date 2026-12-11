import type { WsDisplayMessage } from '@plan-e/shared';
import type { WebSocket } from 'ws';
import type { AppDb } from '../db/index.js';
import { displaysTable } from '../db/schema.js';
import { buildDisplayPayload } from '../services/projectionService.js';
import type { TemplateFileStore } from '../services/templateFileStore.js';

export class DisplayHub {
  private readonly connections = new Map<string, Set<WebSocket>>();

  constructor(
    private readonly db: AppDb,
    private readonly templateFileStore: TemplateFileStore
  ) {}

  register(displayId: string, socket: WebSocket, date?: string): void {
    let set = this.connections.get(displayId);
    if (!set) {
      set = new Set();
      this.connections.set(displayId, set);
    }
    set.add(socket);

    this.sendSnapshot(displayId, socket, date);

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; date?: string };
        if (msg.type === 'ping') {
          const pong: WsDisplayMessage = {
            type: 'pong',
            serverTimeIso: new Date().toISOString(),
          };
          socket.send(JSON.stringify(pong));
        } else if (msg.type === 'request_snapshot') {
          this.sendSnapshot(displayId, socket, msg.date);
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    const cleanup = () => {
      const current = this.connections.get(displayId);
      if (current) {
        current.delete(socket);
        if (current.size === 0) {
          this.connections.delete(displayId);
        }
      }
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
  }

  getOnlineCount(displayId: string): number {
    return this.connections.get(displayId)?.size ?? 0;
  }

  sendSnapshot(displayId: string, socket: WebSocket, date?: string): void {
    const payload = buildDisplayPayload(this.db, this.templateFileStore, displayId, date);
    if (!payload || socket.readyState !== 1) return;
    const message: WsDisplayMessage = {
      type: 'display_snapshot',
      payload,
    };
    socket.send(JSON.stringify(message));
  }

  broadcastDisplay(displayId: string, date?: string): void {
    const set = this.connections.get(displayId);
    if (!set || set.size === 0) return;
    const payload = buildDisplayPayload(this.db, this.templateFileStore, displayId, date);
    if (!payload) return;
    const raw = JSON.stringify({
      type: 'display_snapshot',
      payload,
    } satisfies WsDisplayMessage);

    for (const socket of set) {
      if (socket.readyState === 1) {
        socket.send(raw);
      }
    }
  }

  broadcastAllDisplays(date?: string): void {
    const allDisplays = this.db.select().from(displaysTable).all();
    for (const d of allDisplays) {
      this.broadcastDisplay(d.id, date);
    }
  }
}
