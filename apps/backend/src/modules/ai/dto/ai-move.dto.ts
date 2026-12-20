import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn } from 'class-validator';
import {
  TOTAL_CELLS,
  type AiDifficulty,
  type CellValue,
  type Player,
} from '@caro/shared';

export class AiMoveBodyDto {
  @ApiProperty({ type: [String], description: `Mảng ${TOTAL_CELLS} ô (X | O | null)` })
  @IsArray()
  @ArrayMinSize(TOTAL_CELLS)
  @ArrayMaxSize(TOTAL_CELLS)
  board: CellValue[];

  @ApiProperty({ enum: ['X', 'O'] })
  @IsIn(['X', 'O'])
  ai_player: Player;

  @ApiProperty({ enum: ['easy', 'medium', 'hard'] })
  @IsIn(['easy', 'medium', 'hard'])
  difficulty: AiDifficulty;
}