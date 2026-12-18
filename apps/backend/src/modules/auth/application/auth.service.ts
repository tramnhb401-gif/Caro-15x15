import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthResponseDto, UserProfileDto } from '@caro/shared';
import {
  AUTH_REPOSITORY,
  type IAuthRepository,
} from '../domain/auth.repository.port';

@Injectable()
export class AuthService {
  private readonly sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;

  constructor(
    @Inject(AUTH_REPOSITORY) private readonly authRepo: IAuthRepository,
  ) {}

  async register(
    username: string,
    email: string,
    password: string,
  ): Promise<AuthResponseDto> {
    const normalizedUsername = username.trim();
    const normalizedEmail = email.trim().toLowerCase();
    this.validateCredentials(normalizedUsername, normalizedEmail, password);
    if (await this.authRepo.emailExists(normalizedEmail)) {
      throw new ConflictException('Email đã được sử dụng.');
    }

    const passwordSalt = randomBytes(16).toString('hex');
    let user: UserProfileDto;
    try {
      user = await this.authRepo.createUser({
        username: normalizedUsername,
        email: normalizedEmail,
        passwordSalt,
        passwordHash: this.hashPassword(password, passwordSalt),
      });
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        throw new ConflictException('Email đã được sử dụng.');
      }
      throw error;
    }
    return this.createSession(user);
  }

  async login(email: string, password: string): Promise<AuthResponseDto> {
    const normalizedEmail = email.trim().toLowerCase();
    const user =
      await this.authRepo.findUserWithCredentialsByEmail(normalizedEmail);
    if (
      !user ||
      !this.passwordMatches(password, user.passwordSalt, user.passwordHash)
    ) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    }
    const { passwordSalt: _s, passwordHash: _h, ...profile } = user;
    return this.createSession(profile);
  }

  async logout(authorization?: string): Promise<{ message: string }> {
    const match = authorization?.match(/^Bearer\s+(.+)$/i);
    if (match) {
      await this.authRepo.deleteSessionByTokenHash(this.hashToken(match[1]));
    }
    return { message: 'Đăng xuất thành công.' };
  }

  async getActiveUserId(accessToken: string): Promise<string | null> {
    return this.authRepo.findActiveSessionUserId(this.hashToken(accessToken));
  }

  async getUserProfile(userId: string): Promise<UserProfileDto> {
    const user = await this.authRepo.findUserProfileById(userId);
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản.');
    return user;
  }

  private async createSession(user: UserProfileDto): Promise<AuthResponseDto> {
    const accessToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.sessionLifetimeMs);
    await this.authRepo.createSession(
      user.id,
      this.hashToken(accessToken),
      expiresAt,
    );
    return { accessToken, user };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }

  private validateCredentials(
    username: string,
    email: string,
    password: string,
  ) {
    if (username.length < 2 || username.length > 20) {
      throw new BadRequestException('Tên người chơi phải từ 2 đến 20 ký tự.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Email không đúng định dạng.');
    }
    if (password.length < 8) {
      throw new BadRequestException('Mật khẩu phải từ 8 ký tự trở lên.');
    }
  }

  private hashPassword(password: string, salt: string): string {
    return scryptSync(password, salt, 64).toString('hex');
  }

  private passwordMatches(
    password: string,
    salt: string,
    expectedHash: string,
  ): boolean {
    const actual = Buffer.from(this.hashPassword(password, salt), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }
}
