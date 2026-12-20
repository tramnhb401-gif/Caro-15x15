import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  TOTAL_CELLS,
  type AiDifficulty,
  type GameMode,
  type Player,
} from '@caro/shared';

export class CreateMatchBodyDto {
  @ApiProperty({ enum: ['PVP_LOCAL', 'PVE'] })
  @IsIn(['PVP_LOCAL', 'PVE'])
  mode: GameMode;

  @ApiPropertyOptional({ enum: ['easy', 'medium', 'hard'] })
  @IsOptional()
  @IsIn(['easy', 'medium', 'hard'])
  difficulty?: AiDifficulty;

  @ApiPropertyOptional({ enum: ['X', 'O'], default: 'X' })
  @IsOptional()
  @IsIn(['X', 'O'])
  humanPlayer?: Player;
}

export class MakeMoveBodyDto {
  @ApiProperty({ minimum: 0, maximum: TOTAL_CELLS - 1 })
  @IsInt()
  @Min(0)
  @Max(TOTAL_CELLS - 1)
  moveIndex: number;
}