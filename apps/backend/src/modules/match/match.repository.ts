import type {
  AiDifficulty,
  CellValue,
  GameMode,
  GameStatus,
  MatchResponseDto,
  Player,
} from '@caro/shared';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Match, type MatchDocument } from './schemas/match.schema';

export interface MatchEntity extends MatchResponseDto {
  userId: string;
  version: number;
}

export interface CreateMatchRecord {
  userId: string;
  mode: GameMode;
  difficulty?: AiDifficulty;
  humanPlayer: Player;
  currentTurn: Player;
  board: CellValue[];
  moves: number[];
  status: GameStatus;
  winner: Player | null;
  winningLine: number[];
}

export interface UpdateMatchStateInput {
  board: CellValue[];
  moves: number[];
  currentTurn: Player;
  status: GameStatus;
  winner: Player | null;
  winningLine: number[];
}

export interface IMatchRepository {
  create(input: CreateMatchRecord): Promise<MatchEntity>;
  findById(matchId: string): Promise<MatchEntity | null>;
  updateState(
    matchId: string,
    expectedVersion: number,
    input: UpdateMatchStateInput,
  ): Promise<MatchEntity | null>; // null khi version không khớp (xung đột)
}

@Injectable()
export class MatchRepository implements IMatchRepository {
  constructor(
    @InjectModel(Match.name) private readonly matchModel: Model<Match>,
  ) {}

  async create(input: CreateMatchRecord): Promise<MatchEntity> {
    const doc = await this.matchModel.create(input);
    return this.toEntity(doc);
  }

  async findById(matchId: string): Promise<MatchEntity | null> {
    if (!Types.ObjectId.isValid(matchId)) return null;
    const doc = await this.matchModel.findById(matchId).exec();
    return doc ? this.toEntity(doc) : null;
  }

  async updateState(
    matchId: string,
    expectedVersion: number,
    input: UpdateMatchStateInput,
  ): Promise<MatchEntity | null> {
    // Bản ghi cũ chưa có field version được coi là version 0
    const versionFilter =
      expectedVersion === 0
        ? { $or: [{ version: 0 }, { version: { $exists: false } }] }
        : { version: expectedVersion };
    const doc = await this.matchModel
      .findOneAndUpdate(
        { _id: matchId, ...versionFilter },
        { $set: input, $inc: { version: 1 } },
        { new: true },
      )
      .exec();
    return doc ? this.toEntity(doc) : null;
  }

  private toEntity(match: MatchDocument): MatchEntity {
    return {
      id: match.id,
      version: match.version ?? 0,
      userId: match.userId.toString(),
      mode: match.mode,
      ...(match.difficulty ? { difficulty: match.difficulty } : {}),
      humanPlayer: match.humanPlayer,
      currentTurn: match.currentTurn,
      board: match.board,
      moves: match.moves,
      status: match.status,
      winner: match.winner,
      winningLine: match.winningLine,
    };
  }
}
