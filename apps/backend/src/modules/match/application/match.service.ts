import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  TOTAL_CELLS,
  checkGameResult,
  type CellValue,
  type MatchResponseDto,
  type Player,
} from '@caro/shared';
import { GetAiMoveUseCase } from '../../ai/application/get-ai-move.use-case';
import {
  HISTORY_REPOSITORY,
  type IHistoryRepository,
} from '../../history/domain/history.repository.port';
import {
  MATCH_REPOSITORY,
  type IMatchRepository,
  type MatchEntity,
} from '../domain/match.repository.port';
import { CreateMatchBodyDto } from '../presentation/dto/match.dto';

@Injectable()
export class MatchService {
  constructor(
    @Inject(MATCH_REPOSITORY)
    private readonly matchRepo: IMatchRepository,
    private readonly getAiMove: GetAiMoveUseCase,
    @Inject(HISTORY_REPOSITORY)
    private readonly historyRepo: IHistoryRepository,
  ) {}

  async create(
    userId: string,
    dto: CreateMatchBodyDto,
  ): Promise<MatchResponseDto> {
    if (dto.mode === 'PVE' && !dto.difficulty) {
      throw new BadRequestException('Chế độ PVE phải chọn difficulty.');
    }

    const humanPlayer: Player = dto.humanPlayer ?? 'X';
    const board: CellValue[] = Array<CellValue>(TOTAL_CELLS).fill(null);
    const moves: number[] = [];
    let currentTurn: Player = 'X';

    // Nếu người chơi cầm O ở chế độ PVE -> AI (X) đi nước mở màn ngay
    if (dto.mode === 'PVE' && humanPlayer === 'O' && dto.difficulty) {
      const aiRes = await this.getAiMove.executeAsync(
        board,
        'X',
        dto.difficulty,
      );
      if (aiRes.move_index !== null) {
        board[aiRes.move_index] = 'X';
        moves.push(aiRes.move_index);
        currentTurn = 'O';
      }
    }

    const match = await this.matchRepo.create({
      userId,
      mode: dto.mode,
      ...(dto.difficulty ? { difficulty: dto.difficulty } : {}),
      humanPlayer,
      currentTurn,
      board,
      moves,
      status: 'PLAYING',
      winner: null,
      winningLine: [],
    });

    return this.toResponse(match);
  }

  async getById(userId: string, matchId: string): Promise<MatchResponseDto> {
    const match = await this.loadOwnedMatch(userId, matchId);
    return this.toResponse(match);
  }

  async makeMove(
    userId: string,
    matchId: string,
    moveIndex: number,
  ): Promise<MatchResponseDto> {
    const match = await this.loadOwnedMatch(userId, matchId);

    if (match.status !== 'PLAYING') {
      throw new BadRequestException('Ván đấu đã kết thúc.');
    }
    if (!Number.isInteger(moveIndex) || moveIndex < 0 || moveIndex >= TOTAL_CELLS) {
      throw new BadRequestException('Nước đi không hợp lệ.');
    }
    if (match.mode === 'PVE' && match.currentTurn !== match.humanPlayer) {
      throw new BadRequestException('Chưa đến lượt của bạn.');
    }
    if (match.board[moveIndex] !== null) {
      throw new BadRequestException('Ô này đã được đánh.');
    }

    // 1. Ghi nước đi của người chơi
    const board = [...match.board];
    const moves = [...match.moves];
    const actor = match.currentTurn;
    board[moveIndex] = actor;
    moves.push(moveIndex);

    let result = checkGameResult(board);
    let nextTurn: Player = actor === 'X' ? 'O' : 'X';

    // 2. Nếu PVE và ván chưa kết thúc -> Server tự gọi AI đi ngay
    if (
      result.status === 'PLAYING' &&
      match.mode === 'PVE' &&
      match.difficulty
    ) {
      const aiPlayer: Player = match.humanPlayer === 'X' ? 'O' : 'X';
      const aiRes = await this.getAiMove.executeAsync(
        board,
        aiPlayer,
        match.difficulty,
      );
      if (aiRes.move_index !== null) {
        board[aiRes.move_index] = aiPlayer;
        moves.push(aiRes.move_index);
        result = checkGameResult(board);
        nextTurn = match.humanPlayer;
      }
    }

    const updated = await this.matchRepo.updateState(match.id, match.version, {
      board,
      moves,
      currentTurn: nextTurn,
      status: result.status,
      winner: result.winner,
      winningLine: result.winningLine,
    });
    // Khóa lạc quan: có request khác đã sửa ván này trong lúc ta tính toán
    if (!updated) {
      throw new ConflictException('Ván đấu vừa thay đổi, vui lòng thử lại.');
    }

    // 3. Nếu ván vừa kết thúc -> Server tự lưu lịch sử (kèm moves + aiModelVersion) & cập nhật Elo
    if (result.status !== 'PLAYING') {
      const finalWinner = result.winner ?? 'DRAW';
      await this.historyRepo.createMatch(userId, {
        mode: match.mode,
        ...(match.difficulty ? { difficulty: match.difficulty } : {}),
        winner: finalWinner,
        totalMoves: moves.length,
        humanPlayer: match.humanPlayer,
        moves,
        ...(match.mode === 'PVE'
          ? { aiModelVersion: this.getAiMove.getModelInfo().version }
          : {}),
      });
      if (match.mode === 'PVE') {
        await this.historyRepo.updatePlayerElo(
          userId,
          finalWinner,
          match.humanPlayer,
        );
      }
    }

    return this.toResponse(updated);
  }

  private async loadOwnedMatch(
    userId: string,
    matchId: string,
  ): Promise<MatchEntity> {
    const match = await this.matchRepo.findById(matchId);
    if (!match) throw new NotFoundException('Không tìm thấy ván đấu.');
    if (match.userId !== userId) {
      throw new ForbiddenException('Bạn không có quyền truy cập ván đấu này.');
    }
    return match;
  }

  private toResponse(match: MatchEntity): MatchResponseDto {
    const { userId: _owner, ...dto } = match;
    return dto;
  }
}
