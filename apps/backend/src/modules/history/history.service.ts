import { BadRequestException, Injectable } from '@nestjs/common';
import {
  TOTAL_CELLS,
  type CreateMatchHistoryDto,
  type MatchHistoryDto,
} from '@caro/shared';
import { HistoryRepository } from './history.repository';

@Injectable()
export class HistoryService {
  constructor(
    private readonly repo: HistoryRepository,
  ) {}

  list(userId: string): Promise<MatchHistoryDto[]> {
    return this.repo.findByUserId(userId);
  }

  async create(
    userId: string,
    input: CreateMatchHistoryDto,
  ): Promise<MatchHistoryDto> {
    if (input.mode === 'PVE' && !input.difficulty) {
      throw new BadRequestException('Độ khó AI không hợp lệ.');
    }
    if (!Number.isInteger(input.totalMoves) || input.totalMoves < 1 || input.totalMoves > TOTAL_CELLS) {
      throw new BadRequestException(`totalMoves phải từ 1 đến ${TOTAL_CELLS}.`);
    }
    // Chỉ lưu lịch sử; không cộng Elo từ payload client để chống gian lận (Elo chỉ cập nhật trong MatchService)
    return this.repo.createMatch(userId, input);
  }

  async clear(userId: string): Promise<{ deletedCount: number }> {
    const deletedCount = await this.repo.deleteByUserId(userId);
    return { deletedCount };
  }
}