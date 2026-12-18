import { resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  BOARD_SIZE,
  TOTAL_CELLS,
  WIN_LENGTH,
  checkGameResult,
  type AiDifficulty,
  type AiModelInfoDto,
  type AiMoveResponseDto,
  type CellValue,
  type Player,
} from '@caro/shared';
import {
  AI_MODEL_REPOSITORY,
  type AiModelRecord,
  type IAiModelRepository,
} from '../domain/ai-model.repository.port';
import { RlCaroAgent } from '../rl/rl-agent';

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];
const LINE_VALUES = [0, 3, 20, 200, 3_000, 1_000_000];

@Injectable()
export class GetAiMoveUseCase implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GetAiMoveUseCase.name);
  private readonly rlAgent = new RlCaroAgent();
  private readonly rlModelLoaded: boolean;
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (r: AiMoveResponseDto) => void; reject: (e: Error) => void }
  >();
  private readonly modelPath = resolve(process.cwd(), 'models/caro15-rl.json');

  constructor(
    @Optional()
    @Inject(AI_MODEL_REPOSITORY)
    private readonly aiModelRepo?: IAiModelRepository,
  ) {
    this.rlModelLoaded = this.rlAgent.loadFromFile(this.modelPath);
  }

  async onModuleInit(): Promise<void> {
    if (!this.aiModelRepo) return;
    try {
      await this.aiModelRepo.upsertActiveModel({
        version: this.rlAgent.version,
        algorithm: 'REINFORCE-PolicyGradient-TS+AlphaBeta',
        weightsPath: 'models/caro15-rl.json',
        benchmarkElo: Math.round(this.rlAgent.benchmarkElo),
      });
    } catch (error) {
      this.logger.warn(
        `Không thể đồng bộ AiModel vào MongoDB: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  getModelInfo(): AiModelInfoDto {
    return {
      version: this.rlAgent.version,
      algorithm: 'REINFORCE-PolicyGradient-TS',
      episodesTrained: this.rlAgent.episodesTrained,
      checkpointLoaded: this.rlModelLoaded,
    };
  }

  async listRegisteredModels(): Promise<AiModelRecord[]> {
    if (!this.aiModelRepo) return [];
    return this.aiModelRepo.findAll();
  }

  onModuleDestroy(): void {
    void this.worker?.terminate();
  }

  /**
   * Tính nước đi trong worker thread để không làm đơ server.
   * shortcut: 1 worker duy nhất (các request xếp hàng), nâng lên pool khi tải cao.
   * Khi chạy từ mã TypeScript (test) không có file .js của worker nên tính đồng bộ.
   */
  async executeAsync(
    board: CellValue[],
    aiPlayer: Player,
    difficulty: AiDifficulty,
  ): Promise<AiMoveResponseDto> {
    this.validate(board, aiPlayer, difficulty);
    if (!__filename.endsWith('.js')) {
      return this.execute(board, aiPlayer, difficulty);
    }
    const worker = this.getWorker();
    const id = this.nextRequestId++;
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject });
      worker.postMessage({ id, board, aiPlayer, difficulty });
    });
  }

  private getWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(resolve(__dirname, 'ai-move.worker.js'));
    worker.on(
      'message',
      (msg: { id: number; result?: AiMoveResponseDto; error?: string }) => {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error !== undefined) entry.reject(new Error(msg.error));
        else entry.resolve(msg.result as AiMoveResponseDto);
      },
    );
    const fail = (error: Error) => {
      this.worker = null;
      for (const entry of this.pending.values()) entry.reject(error);
      this.pending.clear();
    };
    worker.on('error', fail);
    worker.on('exit', (code) => fail(new Error(`AI worker dừng (code ${code}).`)));
    this.worker = worker;
    return worker;
  }

  execute(
    board: CellValue[],
    aiPlayer: Player,
    difficulty: AiDifficulty,
  ): AiMoveResponseDto {
    this.validate(board, aiPlayer, difficulty);
    const legalMoves = board.flatMap((cell, index) =>
      cell === null ? [index] : [],
    );
    if (legalMoves.length === 0) return { move_index: null };
    if (difficulty === 'easy') {
      return {
        move_index: legalMoves[Math.floor(Math.random() * legalMoves.length)],
      };
    }

    const candidates = this.getCandidateMoves(board, 2);
    const opponent = this.otherPlayer(aiPlayer);

    const winNow = candidates.find((index) =>
      this.winsAt(board, index, aiPlayer),
    );
    if (winNow !== undefined) return { move_index: winNow };

    const blockNow = candidates.find((index) =>
      this.winsAt(board, index, opponent),
    );
    if (blockNow !== undefined) return { move_index: blockNow };

    if (difficulty === 'medium') {
      return { move_index: this.bestStaticMove(board, candidates, aiPlayer) };
    }
    // Mức 'hard': kết hợp RL Policy (move ordering + leaf value) với Alpha-Beta 2-ply để tránh bẫy 2-3 nước
    const rlSearchChoice = this.bestRlSearchMove(board, aiPlayer);
    if (rlSearchChoice !== null) {
      return { move_index: rlSearchChoice };
    }
    return { move_index: this.bestSearchMove(board, candidates, aiPlayer) };
  }

  private validate(
    board: CellValue[],
    aiPlayer: Player,
    difficulty: AiDifficulty,
  ) {
    if (
      !Array.isArray(board) ||
      board.length !== TOTAL_CELLS ||
      board.some((cell) => cell !== null && cell !== 'X' && cell !== 'O')
    ) {
      throw new BadRequestException(`board phải có ${TOTAL_CELLS} ô hợp lệ.`);
    }
    if (aiPlayer !== 'X' && aiPlayer !== 'O') {
      throw new BadRequestException('ai_player không hợp lệ.');
    }
    if (!['easy', 'medium', 'hard'].includes(difficulty)) {
      throw new BadRequestException('difficulty không hợp lệ.');
    }
  }

  private getCandidateMoves(board: CellValue[], radius = 2): number[] {
    const occupied: number[] = [];
    for (let i = 0; i < board.length; i++) {
      if (board[i] !== null) occupied.push(i);
    }
    if (occupied.length === 0) {
      const center = Math.floor(BOARD_SIZE / 2);
      return [center * BOARD_SIZE + center];
    }

    const candidates = new Set<number>();
    for (const idx of occupied) {
      const row = Math.floor(idx / BOARD_SIZE);
      const col = idx % BOARD_SIZE;
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          const r = row + dr;
          const c = col + dc;
          if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
            const nextIdx = r * BOARD_SIZE + c;
            if (board[nextIdx] === null) candidates.add(nextIdx);
          }
        }
      }
    }
    return Array.from(candidates);
  }

  private winsAt(board: CellValue[], index: number, player: Player): boolean {
    const next = [...board];
    next[index] = player;
    return this.getWinner(next) === player;
  }

  private bestStaticMove(
    board: CellValue[],
    moves: number[],
    player: Player,
  ): number {
    const opponent = this.otherPlayer(player);
    return moves.reduce(
      (best, index) => {
        const next = [...board];
        next[index] = player;
        const ownScore = this.evaluate(next, player);
        const opponentScore = this.evaluate(next, opponent);
        const score = ownScore - opponentScore * 1.1 + this.centerBonus(index);
        return score > best.score ? { index, score } : best;
      },
      { index: moves[0], score: Number.NEGATIVE_INFINITY },
    ).index;
  }

  /** RL-guided Alpha-Beta Search: dùng RL policy để lọc top-6 nước tốt nhất rồi nhìn sâu 2 ply. */
  private bestRlSearchMove(board: CellValue[], aiPlayer: Player): number | null {
    const ranked = this.rlAgent.rankMoves(board, aiPlayer, 2).slice(0, 6);
    if (ranked.length === 0) return null;
    if (ranked.length === 1) return ranked[0].moveIndex;

    const opponent = this.otherPlayer(aiPlayer);
    let bestIndex = ranked[0].moveIndex;
    let bestScore = Number.NEGATIVE_INFINITY;
    let alpha = Number.NEGATIVE_INFINITY;
    const beta = Number.POSITIVE_INFINITY;

    for (const { moveIndex } of ranked) {
      const next = [...board];
      next[moveIndex] = aiPlayer;
      const score = this.rlMinimax(
        next,
        2,
        alpha,
        beta,
        false,
        aiPlayer,
        opponent,
      );
      if (score > bestScore) {
        bestScore = score;
        bestIndex = moveIndex;
      }
      alpha = Math.max(alpha, bestScore);
    }
    return bestIndex;
  }

  private rlMinimax(
    board: CellValue[],
    depth: number,
    alpha: number,
    beta: number,
    maximizing: boolean,
    aiPlayer: Player,
    opponent: Player,
  ): number {
    const winner = this.getWinner(board);
    if (winner) {
      return winner === aiPlayer ? 10_000_000 + depth : -10_000_000 - depth;
    }
    if (depth === 0 || board.every((cell) => cell !== null)) {
      return (
        this.rlAgent.evaluateBoard(board, aiPlayer) * 100 +
        (this.evaluate(board, aiPlayer) - this.evaluate(board, opponent))
      );
    }

    const player = maximizing ? aiPlayer : opponent;
    const ranked = this.rlAgent.rankMoves(board, player, 2).slice(0, 5);
    if (ranked.length === 0) return 0;

    if (maximizing) {
      let value = Number.NEGATIVE_INFINITY;
      for (const { moveIndex } of ranked) {
        const next = [...board];
        next[moveIndex] = player;
        value = Math.max(
          value,
          this.rlMinimax(next, depth - 1, alpha, beta, false, aiPlayer, opponent),
        );
        alpha = Math.max(alpha, value);
        if (alpha >= beta) break;
      }
      return value;
    }

    let value = Number.POSITIVE_INFINITY;
    for (const { moveIndex } of ranked) {
      const next = [...board];
      next[moveIndex] = player;
      value = Math.min(
        value,
        this.rlMinimax(next, depth - 1, alpha, beta, true, aiPlayer, opponent),
      );
      beta = Math.min(beta, value);
      if (alpha >= beta) break;
    }
    return value;
  }

  private bestSearchMove(
    board: CellValue[],
    moves: number[],
    player: Player,
  ): number {
    const ordered = this.orderMoves(board, moves, player).slice(0, 7);
    let bestIndex = ordered[0];
    let bestScore = Number.NEGATIVE_INFINITY;
    let alpha = Number.NEGATIVE_INFINITY;
    const beta = Number.POSITIVE_INFINITY;
    const opponent = this.otherPlayer(player);

    for (const index of ordered) {
      const next = [...board];
      next[index] = player;
      const score = this.minimax(next, 2, alpha, beta, false, player, opponent);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
      alpha = Math.max(alpha, bestScore);
    }
    return bestIndex;
  }

  private minimax(
    board: CellValue[],
    depth: number,
    alpha: number,
    beta: number,
    maximizing: boolean,
    aiPlayer: Player,
    opponent: Player,
  ): number {
    const winner = this.getWinner(board);
    if (winner) {
      return winner === aiPlayer ? 10_000_000 + depth : -10_000_000 - depth;
    }
    if (board.every((cell) => cell !== null) || depth === 0) {
      return this.evaluate(board, aiPlayer) - this.evaluate(board, opponent);
    }

    const player = maximizing ? aiPlayer : opponent;
    const moves = this.getCandidateMoves(board, 2);
    const candidates = this.orderMoves(board, moves, player).slice(0, 7);

    if (maximizing) {
      let value = Number.NEGATIVE_INFINITY;
      for (const index of candidates) {
        const next = [...board];
        next[index] = player;
        value = Math.max(
          value,
          this.minimax(next, depth - 1, alpha, beta, false, aiPlayer, opponent),
        );
        alpha = Math.max(alpha, value);
        if (alpha >= beta) break;
      }
      return value;
    }

    let value = Number.POSITIVE_INFINITY;
    for (const index of candidates) {
      const next = [...board];
      next[index] = player;
      value = Math.min(
        value,
        this.minimax(next, depth - 1, alpha, beta, true, aiPlayer, opponent),
      );
      beta = Math.min(beta, value);
      if (alpha >= beta) break;
    }
    return value;
  }

  private orderMoves(
    board: CellValue[],
    moves: number[],
    player: Player,
  ): number[] {
    const opponent = this.otherPlayer(player);
    return moves
      .map((index) => {
        const next = [...board];
        next[index] = player;
        const score =
          this.evaluate(next, player) -
          this.evaluate(next, opponent) * 1.1 +
          this.centerBonus(index);
        return { index, score };
      })
      .sort((a, b) => b.score - a.score)
      .map((item) => item.index);
  }

  private evaluate(board: CellValue[], player: Player): number {
    let score = 0;
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        for (const [dRow, dCol] of DIRECTIONS) {
          const endRow = row + (WIN_LENGTH - 1) * dRow;
          const endCol = col + (WIN_LENGTH - 1) * dCol;
          if (
            endRow < 0 ||
            endRow >= BOARD_SIZE ||
            endCol < 0 ||
            endCol >= BOARD_SIZE
          ) {
            continue;
          }
          let own = 0;
          let blocked = false;
          for (let offset = 0; offset < WIN_LENGTH; offset++) {
            const cell =
              board[(row + offset * dRow) * BOARD_SIZE + col + offset * dCol];
            if (cell !== null && cell !== player) {
              blocked = true;
              break;
            }
            if (cell === player) own++;
          }
          if (!blocked) score += LINE_VALUES[own];
        }
      }
    }
    return score;
  }

  private centerBonus(index: number): number {
    const center = (BOARD_SIZE - 1) / 2;
    const row = Math.floor(index / BOARD_SIZE);
    const col = index % BOARD_SIZE;
    return BOARD_SIZE - Math.abs(center - row) - Math.abs(center - col);
  }

  private getWinner(board: CellValue[]): Player | null {
    return checkGameResult(board).winner;
  }

  private otherPlayer(player: Player): Player {
    return player === 'X' ? 'O' : 'X';
  }
}