import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type {
  AiDifficulty,
  CellValue,
  GameMode,
  GameStatus,
  Player,
} from '@caro/shared';
import { Types, type HydratedDocument } from 'mongoose';

export type MatchDocument = HydratedDocument<Match>;

@Schema({ timestamps: true, collection: 'matches' })
export class Match {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: ['PVP_LOCAL', 'PVE'] })
  mode: GameMode;

  @Prop({ type: String, enum: ['easy', 'medium', 'hard'] })
  difficulty?: AiDifficulty;

  @Prop({ type: String, required: true, enum: ['X', 'O'], default: 'X' })
  humanPlayer: Player;

  @Prop({ type: String, required: true, enum: ['X', 'O'], default: 'X' })
  currentTurn: Player;

  @Prop({ type: [String], required: true })
  board: CellValue[];

  @Prop({ type: [Number], default: [] })
  moves: number[];

  @Prop({ type: String, required: true, enum: ['PLAYING', 'WIN', 'DRAW'], default: 'PLAYING' })
  status: GameStatus;

  @Prop({ type: String, enum: ['X', 'O', null], default: null })
  winner: Player | null;

  @Prop({ default: 0 })
  version: number;

  @Prop({ type: [Number], default: [] })
  winningLine: number[];
}

export const MatchSchema = SchemaFactory.createForClass(Match);