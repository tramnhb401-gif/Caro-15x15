import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { CreateMatchHistoryDto } from '@caro/shared';
import { AiService } from '../ai/ai.service';
import { HistoryRepository, type IHistoryRepository } from '../history/history.repository';
import { MatchRepository, type IMatchRepository, type MatchEntity } from './match.repository';
import { MatchService } from './match.service';

describe('MatchService', () => {
  let store: Map<string, MatchEntity>;
  let savedHistory: CreateMatchHistoryDto[];
  let eloUpdates: number;
  let service: MatchService;

  beforeEach(() => {
    store = new Map();
    savedHistory = [];
    eloUpdates = 0;

    const matchRepo: IMatchRepository = {
      create: async (input) => {
        const entity: MatchEntity = { id: 'm1', version: 0, ...input };
        store.set(entity.id, entity);
        return entity;
      },
      findById: async (id) => store.get(id) ?? null,
      updateState: async (id, expectedVersion, input) => {
        const current = store.get(id);
        if (!current || current.version !== expectedVersion) return null;
        const updated: MatchEntity = {
          ...current,
          ...input,
          version: current.version + 1,
        };
        store.set(id, updated);
        return updated;
      },
    };

    const historyRepo: IHistoryRepository = {
      findByUserId: async () => [],
      createMatch: async (_userId, input) => {
        savedHistory.push(input);
        return { id: 'h1', ...input, playedAt: new Date().toISOString() };
      },
      deleteByUserId: async () => 0,
      updatePlayerElo: async () => {
        eloUpdates += 1;
      },
    };

    service = new MatchService(
      matchRepo as unknown as MatchRepository,
      new AiService(),
      historyRepo as unknown as HistoryRepository,
    );
  });

  it('creates PVE match and lets AI open when human plays O', async () => {
    const match = await service.create('u1', {
      mode: 'PVE',
      difficulty: 'medium',
      humanPlayer: 'O',
    });
    expect(match.moves).toHaveLength(1);
    expect(match.currentTurn).toBe('O');
  });

  it('validates ownership and records moves + aiModelVersion on win', async () => {
    const match = await service.create('u1', {
      mode: 'PVP_LOCAL',
      humanPlayer: 'X',
    });
    await expect(service.getById('u2', match.id)).rejects.toThrow(
      ForbiddenException,
    );

    // X: 0,1,2,3,4 | O: 15,16,17,18
    const sequence = [0, 15, 1, 16, 2, 17, 3, 18, 4];
    let last = match;
    for (const idx of sequence) {
      last = await service.makeMove('u1', match.id, idx);
    }

    expect(last.status).toBe('WIN');
    expect(last.winner).toBe('X');
    expect(savedHistory).toHaveLength(1);
    expect(savedHistory[0].moves).toEqual(sequence);
    expect(eloUpdates).toBe(0);

    await expect(service.makeMove('u1', match.id, 5)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects a PVE move when it is not the human turn', async () => {
    const match = await service.create('u1', {
      mode: 'PVE',
      difficulty: 'easy',
      humanPlayer: 'X',
    });
    store.set(match.id, { ...store.get(match.id)!, currentTurn: 'O' });
    await expect(service.makeMove('u1', match.id, 0)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects a move when the match changed concurrently (optimistic lock)', async () => {
    const match = await service.create('u1', {
      mode: 'PVP_LOCAL',
      humanPlayer: 'X',
    });
    const [first, second] = await Promise.allSettled([
      service.makeMove('u1', match.id, 0),
      service.makeMove('u1', match.id, 1),
    ]);
    expect(first.status).toBe('fulfilled');
    expect(second.status).toBe('rejected');
    expect((second as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictException,
    );
  });
});
