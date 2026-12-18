import type {
  AiDifficulty,
  CellValue,
  GameMode,
  GameStatus,
  MatchResponseDto,
  Player,
} from '@caro/shared';

export const MATCH_REPOSITORY = Symbol('MATCH_REPOSITORY');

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
