import type { CreateMatchHistoryDto, MatchHistoryDto, Player } from '@caro/shared';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { MatchHistory } from './schemas/match-history.schema';

export interface IHistoryRepository {
  findByUserId(userId: string, limit?: number): Promise<MatchHistoryDto[]>;
  createMatch(userId: string, input: CreateMatchHistoryDto): Promise<MatchHistoryDto>;
  deleteByUserId(userId: string): Promise<number>;
  updatePlayerElo(userId: string, winner: Player | 'DRAW', humanPlayer?: Player): Promise<void>;
}

@Injectable()
export class HistoryRepository implements IHistoryRepository {
  constructor(
    @InjectModel(MatchHistory.name)
    private readonly historyModel: Model<MatchHistory>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  async findByUserId(userId: string, limit = 100): Promise<MatchHistoryDto[]> {
    const rows = await this.historyModel
      .find({ userId })
      .sort({ playedAt: -1 })
      .limit(limit)
      .lean()
      .exec();
    return rows.map((m) => ({
      id: m._id.toString(),
      mode: m.mode,
      ...(m.difficulty ? { difficulty: m.difficulty } : {}),
      winner: m.winner,
      humanPlayer: m.humanPlayer ?? 'X',
      totalMoves: m.totalMoves,
      playedAt: m.playedAt.toISOString(),
    }));
  }

  async createMatch(
    userId: string,
    input: CreateMatchHistoryDto,
  ): Promise<MatchHistoryDto> {
    const created = await this.historyModel.create({
      ...input,
      userId,
      playedAt: new Date(),
    });
    return {
      id: created.id,
      mode: created.mode,
      ...(created.difficulty ? { difficulty: created.difficulty } : {}),
      winner: created.winner,
      humanPlayer: created.humanPlayer ?? 'X',
      totalMoves: created.totalMoves,
      playedAt: created.playedAt.toISOString(),
    };
  }

  async deleteByUserId(userId: string): Promise<number> {
    const res = await this.historyModel.deleteMany({ userId }).exec();
    return res.deletedCount;
  }

  async updatePlayerElo(
    userId: string,
    winner: Player | 'DRAW',
    humanPlayer: Player = 'X',
  ): Promise<void> {
    const result: 'wins' | 'losses' | 'draws' =
      winner === 'DRAW' ? 'draws' : winner === humanPlayer ? 'wins' : 'losses';
    const delta = result === 'draws' ? 5 : result === 'wins' ? 25 : -15;
    // Một lệnh update dạng pipeline: nguyên tử, không bị ghi đè khi 2 ván kết thúc cùng lúc
    await this.userModel
      .updateOne({ _id: userId }, [
        {
          $set: {
            [result]: { $add: [`$${result}`, 1] },
            elo: { $max: [100, { $add: ['$elo', delta] }] },
          },
        },
      ])
      .exec();
  }
}
