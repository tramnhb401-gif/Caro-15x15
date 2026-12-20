import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { HistoryService } from './history.service';
import { CreateMatchHistoryBodyDto } from './dto/create-match-history.dto';

interface AuthenticatedRequest extends Request {
  userId: string;
}

@ApiTags('History')
@ApiBearerAuth()
@Controller('history')
@UseGuards(AuthGuard)
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.historyService.list(request.userId);
  }

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateMatchHistoryBodyDto,
  ) {
    return this.historyService.create(request.userId, body);
  }

  @Delete()
  clear(@Req() request: AuthenticatedRequest) {
    return this.historyService.clear(request.userId);
  }
}