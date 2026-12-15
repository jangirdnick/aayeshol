import { IsIn, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Payload for permanently deleting the authenticated user's account.
 * Requires the account password plus an explicit `DELETE` confirmation to
 * prevent accidental or CSRF-style destructive requests.
 */
export class DeleteAccountDto {
  @IsNotEmpty({ message: 'Password is required to delete your account.' })
  @IsString()
  @MinLength(1, { message: 'Password is required to delete your account.' })
  @MaxLength(128, { message: 'Password must not exceed 128 characters.' })
  password!: string;

  @IsNotEmpty({ message: 'Type DELETE to confirm account deletion.' })
  @IsIn(['DELETE'], { message: 'Type DELETE to confirm account deletion.' })
  confirmation!: 'DELETE';
}
