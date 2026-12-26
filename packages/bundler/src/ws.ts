/**
 * Minimal WebSocket server for development notifications. Only supports
 * server-to-client text frames (reload/error), which is all the dev
 * protocol needs; clients never send frames.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export interface DevSocket {
  send(payload: unknown): void;
  close(): void;
}

export interface DevSocketServer {
  handleUpgrade(request: IncomingMessage, socket: Duplex): void;
  broadcast(payload: unknown): void;
  broadcastExcept(payload: unknown, exclude: DevSocket): void;
  connections(): number;
  close(): void;
}

export function createDevSocketServer(): DevSocketServer {
  const sockets = new Set<{ socket: Duplex; send: (data: string) => void }>();
  const dead = new Set<{ socket: Duplex; send: (data: string) => void }>();

  return {
    handleUpgrade(request, socket) {
      const key = request.headers['sec-websocket-key'];
      if (typeof key !== 'string' || key === '') {
        socket.destroy();
        return;
      }
      const accept = createHash('sha1').update(`${key}${WS_GUID}`).digest('base64');
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
      const client = {
        socket,
        send: (data: string): void => {
          try {
            socket.write(encodeTextFrame(data));
          } catch {
            dead.add(client);
          }
        },
      };
      sockets.add(client);
      socket.on('close', () => {
        sockets.delete(client);
      });
      socket.on('error', () => {
        sockets.delete(client);
      });
      socket.on('data', (chunk: Buffer) => {
        // Close frame (opcode 0x88) -> close the socket politely.
        if (chunk.length > 0 && (chunk[0]! & 0x0f) === 0x08) {
          sockets.delete(client);
          socket.end();
        }
        // All other client frames are ignored.
      });
    },

    broadcast(payload) {
      const data = JSON.stringify(payload);
      for (const client of sockets) {
        client.send(data);
      }
      for (const client of dead) {
        sockets.delete(client);
      }
    },

    broadcastExcept(payload, exclude) {
      const data = JSON.stringify(payload);
      for (const client of sockets) {
        if (client.socket !== (exclude as unknown as { socket: Duplex }).socket) {
          client.send(data);
        }
      }
    },

    connections() {
      return sockets.size;
    },

    close() {
      for (const client of sockets) {
        client.socket.destroy();
      }
      sockets.clear();
    },
  };
}

/** Encode a text frame per RFC 6455 section 5. */
function encodeTextFrame(data: string): Buffer {
  const payload = Buffer.from(data, 'utf8');
  const length = payload.length;
  let header: Buffer;
  if (length < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x81; // FIN + text opcode
    header[1] = length;
  } else if (length < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  return Buffer.concat([header, payload]);
}
