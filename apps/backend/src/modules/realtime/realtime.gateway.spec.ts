import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { MatchHistoryDto } from '@caro/shared';
import { WebSocket } from 'ws';
import type { AuthService } from '../auth/application/auth.service';
import type { IHistoryRepository } from '../history/domain/history.repository.port';
import { RealtimeGateway } from './application/realtime.gateway';

type Msg = { event: string; payload: unknown };

function open(url: string): Promise<{ ws: WebSocket; inbox: Msg[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const inbox: Msg[] = [];
    ws.on('message', (d) => inbox.push(JSON.parse(d.toString())));
    ws.on('open', () => resolve({ ws, inbox }));
    ws.on('error', reject);
  });
}

async function waitFor(inbox: Msg[], event: string, from = 0): Promise<Msg> {
  for (let i = 0; i < 100; i++) {
    const found = inbox.slice(from).find((m) => m.event === event);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`timeout waiting for ${event}`);
}

describe('RealtimeGateway', () => {
  let server: Server;
  let gateway: RealtimeGateway;
  let url: string;
  const saved: Array<{ userId: string; winner: string; humanPlayer?: string }> = [];
  const elo: Array<{ userId: string; winner: string; role?: string }> = [];

  beforeEach(async () => {
    saved.length = 0;
    elo.length = 0;
    const auth = {
      getActiveUserId: async (t: string) => (t.startsWith('tok-') ? t : null),
    } as unknown as AuthService;
    const history = {
      createMatch: async (
        userId: string,
        input: { winner: string; humanPlayer?: string },
      ) => {
        saved.push({ userId, winner: input.winner, humanPlayer: input.humanPlayer });
        return {} as MatchHistoryDto;
      },
      updatePlayerElo: async (userId: string, winner: string, role?: string) => {
        elo.push({ userId, winner, role });
      },
    } as unknown as IHistoryRepository;
    gateway = new RealtimeGateway(auth, history);
    server = createServer();
    gateway.attach(server);
    await new Promise<void>((r) => server.listen(0, r));
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`;
  });

  afterEach(async () => {
    gateway.onModuleDestroy();
    await new Promise((r) => server.close(r));
  });

  async function login(token: string) {
    const c = await open(url);
    c.ws.send(JSON.stringify({ event: 'auth', payload: { token } }));
    await waitFor(c.inbox, 'connected');
    return c;
  }

  it('closes connections that send an invalid token', async () => {
    const c = await open(url);
    const closed = new Promise<number>((r) => c.ws.on('close', (code) => r(code)));
    c.ws.send(JSON.stringify({ event: 'auth', payload: { token: 'bad' } }));
    expect(await closed).toBe(4401);
  });

  it('rejects room events before authentication', async () => {
    const c = await open(url);
    const closed = new Promise<number>((r) => c.ws.on('close', (code) => r(code)));
    c.ws.send(JSON.stringify({ event: 'room:join', payload: { roomId: 'r' } }));
    expect(await closed).toBe(4401);
  });

  it('plays a PvP game, then saves history and Elo for both players', async () => {
    const a = await login('tok-a');
    const b = await login('tok-b');
    a.ws.send(JSON.stringify({ event: 'room:join', payload: { roomId: 'r1' } }));
    await waitFor(a.inbox, 'room:joined');
    b.ws.send(JSON.stringify({ event: 'room:join', payload: { roomId: 'r1' } }));
    await waitFor(b.inbox, 'room:joined');

    // X: 0..4, O: 15..18
    const seq: Array<[typeof a, number]> = [
      [a, 0], [b, 15], [a, 1], [b, 16], [a, 2], [b, 17], [a, 3], [b, 18], [a, 4],
    ];
    for (const [c, i] of seq) {
      c.ws.send(JSON.stringify({ event: 'room:move', payload: { moveIndex: i } }));
      await new Promise((r) => setTimeout(r, 30));
    }
    for (let i = 0; i < 100 && saved.length < 2; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(saved).toEqual(
      expect.arrayContaining([
        { userId: 'tok-a', winner: 'X', humanPlayer: 'X' },
        { userId: 'tok-b', winner: 'X', humanPlayer: 'O' },
      ]),
    );
    expect(elo).toHaveLength(2);
    a.ws.close();
    b.ws.close();
  });

  it('gives the win to the opponent when a player leaves mid-game', async () => {
    const a = await login('tok-a');
    const b = await login('tok-b');
    a.ws.send(JSON.stringify({ event: 'room:join', payload: { roomId: 'r2' } }));
    await waitFor(a.inbox, 'room:joined');
    b.ws.send(JSON.stringify({ event: 'room:join', payload: { roomId: 'r2' } }));
    await waitFor(b.inbox, 'room:joined');
    a.ws.send(JSON.stringify({ event: 'room:move', payload: { moveIndex: 0 } }));
    await new Promise((r) => setTimeout(r, 50));
    a.ws.close();
    for (let i = 0; i < 100 && saved.length < 2; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(saved.map((s) => s.winner)).toEqual(['O', 'O']);
    b.ws.close();
  });
});
