import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { MatchService } from './match.service';
import { CreateMatchBodyDto, MakeMoveBodyDto } from './dto/match.dto';

interface AuthenticatedRequest extends Request {
  userId: string;
}

@ApiTags('Matches')
@ApiBearerAuth()
@Controller('matches')
@UseGuards(AuthGuard)
export class MatchController {
  constructor(private readonly matchService: MatchService) {}

  @Post()
  create(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateMatchBodyDto,
  ) {
    return this.matchService.create(req.userId, body);
  }

  @Get(':id')
  getOne(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.matchService.getById(req.userId, id);
  }

  @Post(':id/move')
  move(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: MakeMoveBodyDto,
  ) {
    return this.matchService.makeMove(req.userId, id, body.moveIndex);
  }
}