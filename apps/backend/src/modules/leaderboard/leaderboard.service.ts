import { Injectable } from '@nestjs/common';
import type { LeaderboardEntryDto } from '@caro/shared';
import { LeaderboardRepository } from './leaderboard.repository';

@Injectable()
export class LeaderboardService {
  constructor(
    private readonly leaderboardRepo: LeaderboardRepository,
  ) {}

  list(): Promise<LeaderboardEntryDto[]> {
    return this.leaderboardRepo.findTopPlayers(100);
  }
}
