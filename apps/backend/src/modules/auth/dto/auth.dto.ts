import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterBodyDto {
  @ApiProperty({ example: 'CaroMaster' })
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  username: string;

  @ApiProperty({ example: 'you@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'matkhau123' })
  @IsString()
  @MinLength(8)
  password: string;
}

export class LoginBodyDto {
  @ApiProperty({ example: 'you@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @MinLength(1)
  password: string;
}