import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  TOTAL_CELLS,
  checkGameResult,
  type CellValue,
  type GameStatus,
  type Player,
} from '@caro/shared';
import { WebSocket, WebSocketServer } from 'ws';
import { AuthService } from '../../auth/application/auth.service';
import {
  HISTORY_REPOSITORY,
  type IHistoryRepository,
} from '../../history/domain/history.repository.port';

const AUTH_TIMEOUT_MS = 5_000;
const HEARTBEAT_MS = 30_000;
const MAX_PAYLOAD_BYTES = 1024;

interface ConnectedClient {
  userId: string | null; // null cho tới khi gửi event `auth` hợp lệ
  ws: WebSocket;
  roomId: string | null;
  alive: boolean;
}

interface PvPRoom {
  roomId: string;
  players: Partial<Record<Player, ConnectedClient>>;
  // Lưu userId riêng để vẫn ghi được kết quả khi một người đã ngắt kết nối
  playerIds: Partial<Record<Player, string>>;
  board: CellValue[];
  moves: number[];
  currentTurn: Player;
  status: GameStatus;
  winner: Player | null;
  winningLine: number[];
  saved: boolean;
}

// shortcut: phòng PvP nằm trong RAM của 1 instance; nâng lên Redis Pub/Sub khi chạy nhiều node.
@Injectable()
export class RealtimeGateway implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly clients = new Set<ConnectedClient>();
  private readonly rooms = new Map<string, PvPRoom>();
  private readonly wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
  });
  private heartbeat: NodeJS.Timeout | null = null;

  constructor(
    private readonly authService: AuthService,
    @Inject(HISTORY_REPOSITORY)
    private readonly historyRepo: IHistoryRepository,
  ) {}

  attach(server: Server): void {
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      if (pathname !== '/ws') {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws));
    });
    this.heartbeat = setInterval(() => this.checkHeartbeat(), HEARTBEAT_MS);
    this.heartbeat.unref();
    this.logger.log('WebSocket Gateway attached on /ws');
  }

  onModuleDestroy(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const client of this.clients) client.ws.terminate();
    this.clients.clear();
    this.rooms.clear();
    this.wss.close();
  }

  private checkHeartbeat(): void {
    for (const client of this.clients) {
      if (!client.alive) {
        client.ws.terminate();
        continue;
      }
      client.alive = false;
      client.ws.ping();
    }
  }

  private onConnection(ws: WebSocket): void {
    const client: ConnectedClient = {
      userId: null,
      ws,
      roomId: null,
      alive: true,
    };
    this.clients.add(client);

    // Token gửi qua message đầu tiên (không nằm trên URL nên không lọt vào log/proxy)
    const authTimer = setTimeout(() => {
      if (!client.userId) ws.close(4001, 'auth timeout');
    }, AUTH_TIMEOUT_MS);

    ws.on('pong', () => {
      client.alive = true;
    });
    ws.on('message', (data) => {
      void this.handleMessage(client, data.toString()).catch((error: unknown) =>
        this.logger.error(error instanceof Error ? error.message : String(error)),
      );
    });
    ws.on('close', () => {
      clearTimeout(authTimer);
      this.clients.delete(client);
      void this.leaveCurrentRoom(client);
    });
    ws.on('error', () => ws.terminate());
  }

  private async handleMessage(client: ConnectedClient, raw: string): Promise<void> {
    let parsed: { event?: string; payload?: Record<string, unknown> };
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      return;
    }

    if (parsed.event === 'auth') {
      if (client.userId) return;
      const token = String(parsed.payload?.token ?? '');
      const userId = token
        ? await this.authService.getActiveUserId(token)
        : null;
      if (!userId) {
        client.ws.close(4401, 'unauthorized');
        return;
      }
      client.userId = userId;
      this.send(client.ws, 'connected', { userId });
      return;
    }

    if (!client.userId) {
      client.ws.close(4401, 'unauthorized');
      return;
    }

    switch (parsed.event) {
      case 'ping':
        this.send(client.ws, 'pong', { ts: Date.now() });
        break;
      case 'room:join': {
        const roomId = String(parsed.payload?.roomId ?? '').trim();
        if (roomId) await this.joinRoom(client, roomId);
        break;
      }
      case 'room:move':
        await this.handleRoomMove(client, Number(parsed.payload?.moveIndex));
        break;
      case 'room:leave':
        await this.leaveCurrentRoom(client);
        break;
    }
  }

  private async joinRoom(client: ConnectedClient, roomId: string): Promise<void> {
    await this.leaveCurrentRoom(client);
    let room = this.rooms.get(roomId);
    if (!room) {
      room = {
        roomId,
        players: {},
        playerIds: {},
        board: Array<CellValue>(TOTAL_CELLS).fill(null),
        moves: [],
        currentTurn: 'X',
        status: 'PLAYING',
        winner: null,
        winningLine: [],
        saved: false,
      };
      this.rooms.set(roomId, room);
    }

    if (room.status !== 'PLAYING') {
      this.send(client.ws, 'room:error', { message: 'Ván đấu đã kết thúc.' });
      return;
    }
    if (
      room.playerIds.X === client.userId ||
      room.playerIds.O === client.userId
    ) {
      this.send(client.ws, 'room:error', { message: 'Bạn đã ở trong phòng này.' });
      return;
    }

    let role: Player;
    if (!room.players.X) role = 'X';
    else if (!room.players.O) role = 'O';
    else {
      this.send(client.ws, 'room:error', { message: 'Phòng đã đủ 2 người.' });
      return;
    }
    room.players[role] = client;
    room.playerIds[role] = client.userId!;

    client.roomId = roomId;
    this.send(client.ws, 'room:joined', { roomId, role });
    this.broadcastRoomState(room);
  }

  private async handleRoomMove(
    client: ConnectedClient,
    moveIndex: number,
  ): Promise<void> {
    if (!client.roomId) return;
    const room = this.rooms.get(client.roomId);
    if (!room || room.status !== 'PLAYING') return;
    // Phải có đủ 2 người mới được đi
    if (!room.players.X || !room.players.O) return;

    const actor: Player | null =
      room.players.X === client ? 'X' : room.players.O === client ? 'O' : null;
    if (!actor || actor !== room.currentTurn) return;
    if (
      !Number.isInteger(moveIndex) ||
      moveIndex < 0 ||
      moveIndex >= TOTAL_CELLS ||
      room.board[moveIndex] !== null
    ) {
      return;
    }

    room.board[moveIndex] = actor;
    room.moves.push(moveIndex);
    const res = checkGameResult(room.board);
    room.status = res.status;
    room.winner = res.winner;
    room.winningLine = res.winningLine;
    room.currentTurn = actor === 'X' ? 'O' : 'X';
    this.broadcastRoomState(room);
    if (room.status !== 'PLAYING') await this.persistResult(room);
  }

  private async leaveCurrentRoom(client: ConnectedClient): Promise<void> {
    if (!client.roomId) return;
    const room = this.rooms.get(client.roomId);
    client.roomId = null;
    if (!room) return;

    const role: Player | null =
      room.players.X === client ? 'X' : room.players.O === client ? 'O' : null;
    if (!role) return;
    delete room.players[role];

    // Rời giữa ván khi đối thủ còn đó => đối thủ thắng (xử thua bỏ cuộc)
    const opponent: Player = role === 'X' ? 'O' : 'X';
    if (room.status === 'PLAYING' && room.players[opponent]) {
      room.status = 'WIN';
      room.winner = opponent;
      room.winningLine = [];
      this.broadcastRoomState(room);
      await this.persistResult(room);
    }
    delete room.playerIds[role];

    if (!room.players.X && !room.players.O) {
      this.rooms.delete(room.roomId);
    } else {
      this.broadcastRoomState(room);
    }
  }

  // Lưu lịch sử + cập nhật Elo cho cả hai người chơi (đúng một lần mỗi ván)
  private async persistResult(room: PvPRoom): Promise<void> {
    if (room.saved || room.moves.length === 0) return;
    room.saved = true;
    const winner: Player | 'DRAW' = room.winner ?? 'DRAW';
    for (const role of ['X', 'O'] as const) {
      const userId = room.playerIds[role];
      if (!userId) continue;
      try {
        await this.historyRepo.createMatch(userId, {
          mode: 'PVP_ONLINE',
          winner,
          totalMoves: room.moves.length,
          humanPlayer: role,
          moves: room.moves,
        });
        await this.historyRepo.updatePlayerElo(userId, winner, role);
      } catch (error) {
        this.logger.error(
          `Không lưu được kết quả PvP cho ${userId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  private send(ws: WebSocket, event: string, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event, payload }));
  }

  private broadcastRoomState(room: PvPRoom): void {
    const payload = {
      roomId: room.roomId,
      players: {
        X: room.playerIds.X ?? null,
        O: room.playerIds.O ?? null,
      },
      board: room.board,
      currentTurn: room.currentTurn,
      status: room.status,
      winner: room.winner,
      winningLine: room.winningLine,
    };
    for (const role of ['X', 'O'] as const) {
      const player = room.players[role];
      if (player) this.send(player.ws, 'room:state', payload);
    }
  }
}
