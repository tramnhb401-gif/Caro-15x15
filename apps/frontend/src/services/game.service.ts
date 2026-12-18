import type {
  CreateMatchRequestDto,
  MakeMoveRequestDto,
  MatchResponseDto,
} from '@caro/shared';
import { httpClient } from '../core/http/client';

const hasRemoteApi = () => Boolean(process.env.EXPO_PUBLIC_API_URL);

export const gameService = {
  hasRemoteApi,

  async createMatch(
    req: CreateMatchRequestDto,
  ): Promise<MatchResponseDto | null> {
    if (!hasRemoteApi()) return null;
    return httpClient.post<MatchResponseDto, CreateMatchRequestDto>(
      '/api/v1/matches',
      req,
    );
  },

  async getMatch(matchId: string): Promise<MatchResponseDto> {
    return httpClient.get<MatchResponseDto>(`/api/v1/matches/${matchId}`);
  },

  async submitMatchMove(
    matchId: string,
    moveIndex: number,
  ): Promise<MatchResponseDto> {
    return httpClient.post<MatchResponseDto, MakeMoveRequestDto>(
      `/api/v1/matches/${matchId}/move`,
      { moveIndex },
    );
  },

};
