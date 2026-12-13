import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @IsNotEmpty({ message: 'First name is required.' })
  @MinLength(2, { message: 'First name must be at least 2 characters.' })
  @MaxLength(60, { message: 'First name must not exceed 60 characters.' })
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60, { message: 'Last name must not exceed 60 characters.' })
  lastName?: string;
}

export class SessionIdParamDto {
  @IsString()
  @IsNotEmpty()
  id!: string;
}
