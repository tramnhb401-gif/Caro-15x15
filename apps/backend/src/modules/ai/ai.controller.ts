import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AiService } from './ai.service';
import { AiMoveBodyDto } from './dto/ai-move.dto';

@ApiTags('AI')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Get('model')
  modelInfo() {
    return this.aiService.getModelInfo();
  }

  @Get('models')
  listModels() {
    return this.aiService.listRegisteredModels();
  }

  @Post('move')
  move(@Body() body: AiMoveBodyDto) {
    return this.aiService.executeAsync(body.board, body.ai_player, body.difficulty);
  }
}
