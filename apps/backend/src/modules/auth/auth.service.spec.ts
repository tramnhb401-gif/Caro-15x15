import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthRepository, type IAuthRepository, type StoredUser } from './auth.repository';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let storedUser: StoredUser | null;
  let sessions: Map<string, string>;
  let repo: IAuthRepository;
  let service: AuthService;

  beforeEach(() => {
    storedUser = null;
    sessions = new Map();
    repo = {
      emailExists: async (email) => storedUser?.email === email,
      createUser: async (input) => {
        storedUser = {
          id: 'u1',
          username: input.username,
          email: input.email,
          elo: 1000,
          wins: 0,
          losses: 0,
          draws: 0,
          passwordSalt: input.passwordSalt,
          passwordHash: input.passwordHash,
        };
        const { passwordSalt: _s, passwordHash: _h, ...profile } = storedUser;
        return profile;
      },
      findUserWithCredentialsByEmail: async (email) =>
        storedUser?.email === email ? storedUser : null,
      findUserProfileById: async (userId) => {
        if (!storedUser || storedUser.id !== userId) return null;
        const { passwordSalt: _s, passwordHash: _h, ...profile } = storedUser;
        return profile;
      },
      createSession: async (userId, tokenHash) => {
        sessions.set(tokenHash, userId);
      },
      deleteSessionByTokenHash: async (tokenHash) => {
        sessions.delete(tokenHash);
      },
      findActiveSessionUserId: async (tokenHash) => sessions.get(tokenHash) ?? null,
    };
    service = new AuthService(repo as unknown as AuthRepository);
  });

  it('registers, logs in, resolves active session, and logs out', async () => {
    const reg = await service.register('CaroPro', 'pro@caro.dev', 'secret123');
    expect(reg.user.email).toBe('pro@caro.dev');
    expect(await service.getActiveUserId(reg.accessToken)).toBe('u1');

    const logged = await service.login('pro@caro.dev', 'secret123');
    expect(logged.user.username).toBe('CaroPro');

    await service.logout(`Bearer ${reg.accessToken}`);
    expect(await service.getActiveUserId(reg.accessToken)).toBeNull();
  });

  it('rejects duplicate email and invalid password', async () => {
    await service.register('CaroPro', 'pro@caro.dev', 'secret123');
    await expect(
      service.register('Other', 'pro@caro.dev', 'secret123'),
    ).rejects.toThrow(ConflictException);
    await expect(service.login('pro@caro.dev', 'wrong')).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
