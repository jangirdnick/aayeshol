/**
 * Safe user profile returned in API responses.
 * Never includes password hash, raw tokens, or OTPs.
 */
export interface SafeUser {
  id: string;
  name: string;
  lastName: string | null;
  email: string;
  emailVerified: boolean;
  avatar: string | null;
  role: string;
  createdAt: Date | string; // Dates are often serialized as ISO strings in JSON responses
  updatedAt: Date | string;
}

export interface UpdateProfilePayload {
  name: string;
  lastName?: string;
}

/**
 * Expected request body for DELETE /auth/account.
 * Requires the account password plus an explicit `DELETE` confirmation.
 */
export interface DeleteAccountPayload {
  password: string;
  confirmation: 'DELETE';
}

export interface UserSessionSummary {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

/**
 * Expected request body for POST /auth/register
 */
export interface RegisterRequestPayload {
  name: string;
  lastName?: string;
  email: string;
  password: string;
  avatar?: string;
}

/**
 * Expected request body for POST /auth/login
 */
export interface LoginRequestPayload {
  email: string;
  password: string;
}

/**
 * Expected request body for POST /auth/verify-otp
 */
export interface VerifyLoginOtpRequestPayload {
  challengeId: string;
  otp: string;
}

/**
 * Expected request body for POST /auth/verify-email
 */
export interface VerifyEmailRequestPayload {
  challengeId: string;
  otp: string;
}

/**
 * Expected request body for POST /auth/forgot-password
 */
export interface ForgotPasswordRequestPayload {
  email: string;
}

/**
 * Expected request body for POST /auth/reset-password
 */
export interface ResetPasswordRequestPayload {
  challengeId: string;
  otp: string;
  newPassword: string;
}

/**
 * Successful response data from POST /auth/login
 * Normal users receive `challengeId` for Step 2 OTP verification.
 * Allowlisted demo access emails receive `bypassedOtp: true` with `accessToken` and `user`.
 */
export interface LoginChallengeResponse {
  challengeId?: string;
  bypassedOtp?: boolean;
  accessToken?: string;
  user?: SafeUser;
}

/**
 * Successful response data from POST /auth/register
 */
export interface RegisterChallengeResponse {
  challengeId?: string;
  userId: string;
  bypassedOtp?: boolean;
  accessToken?: string;
  user?: SafeUser;
}

/**
 * Successful response data from POST /auth/verify-otp or POST /auth/refresh
 */
export interface TokenPairResponse {
  accessToken: string;
  user?: SafeUser;
}
