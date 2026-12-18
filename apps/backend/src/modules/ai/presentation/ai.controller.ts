import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GetAiMoveUseCase } from '../application/get-ai-move.use-case';
import { AiMoveBodyDto } from './dto/ai-move.dto';

@ApiTags('AI')
@Controller('ai')
export class AiController {
  constructor(private readonly getAiMove: GetAiMoveUseCase) {}

  @Get('model')
  modelInfo() {
    return this.getAiMove.getModelInfo();
  }

  @Get('models')
  listModels() {
    return this.getAiMove.listRegisteredModels();
  }

  @Post('move')
  move(@Body() body: AiMoveBodyDto) {
    return this.getAiMove.executeAsync(body.board, body.ai_player, body.difficulty);
  }
}
