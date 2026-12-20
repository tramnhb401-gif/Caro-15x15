import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import {
  TOTAL_CELLS,
  type AiDifficulty,
  type GameMode,
  type Player,
} from '@caro/shared';

export class CreateMatchHistoryBodyDto {
  @ApiProperty({ enum: ['PVP_LOCAL', 'PVE'] })
  @IsIn(['PVP_LOCAL', 'PVE'])
  mode: GameMode;

  @ApiPropertyOptional({ enum: ['easy', 'medium', 'hard'] })
  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: AiDifficulty;

  @ApiProperty({ enum: ['X', 'O', 'DRAW'] })
  @IsIn(['X', 'O', 'DRAW'])
  winner: Player | 'DRAW';

  @ApiProperty({ minimum: 1, maximum: TOTAL_CELLS })
  @IsInt()
  @Min(1)
  @Max(TOTAL_CELLS)
  totalMoves: number;

  @ApiPropertyOptional({ enum: ['X', 'O'] })
  @IsOptional()
  @IsIn(['X', 'O'])
  humanPlayer?: Player;

  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TOTAL_CELLS)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(TOTAL_CELLS - 1, { each: true })
  moves?: number[];

  @ApiPropertyOptional({ example: 'ts-rl-pg-v1' })
  @IsOptional()
  @IsString()
  aiModelVersion?: string;
}