import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { TOTAL_CELLS, type AiDifficulty, type GameMode, type Player } from '@caro/shared';

export type MatchHistoryDocument = HydratedDocument<MatchHistory>;

@Schema({ collection: 'match_history' })
export class MatchHistory {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: ['X', 'O'], default: 'X' })
  humanPlayer: Player;

  @Prop({ type: [Number], default: [] })
  moves: number[]; // Chuỗi chỉ số ô (0..224) theo thứ tự đánh — dữ liệu vàng cho RL

  @Prop({ type: String })
  aiModelVersion?: string; // vd: "minimax-v1" hoặc "rl-ppo-v3"

  @Prop({ type: String, required: true, enum: ['PVP_LOCAL', 'PVP_ONLINE', 'PVE'] })
  mode: GameMode;

  @Prop({ type: String, enum: ['easy', 'medium', 'hard'] })
  difficulty?: AiDifficulty;

  @Prop({ type: String, required: true, enum: ['X', 'O', 'DRAW'] })
  winner: Player | 'DRAW';

  @Prop({ required: true, min: 1, max: TOTAL_CELLS })
  totalMoves: number;

  @Prop({ required: true, default: Date.now })
  playedAt: Date;
}

export const MatchHistorySchema = SchemaFactory.createForClass(MatchHistory);
MatchHistorySchema.index({ userId: 1, playedAt: -1 });
