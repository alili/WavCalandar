import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

const getJwtSecret = (): Uint8Array => {
  const secret = process.env.JWT_SECRET || 'wavcalandar-dev-jwt-secret-change-in-prod';
  return new TextEncoder().encode(secret);
};

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return timingSafeEqual(derived, keyBuf);
}

export interface AuthTokenPayload {
  sub: string;
  role: 'ADMIN' | 'USER';
  name: string;
}

export async function signAuthToken(payload: AuthTokenPayload): Promise<string> {
  return new SignJWT({ role: payload.role, name: payload.name })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecret());
}

export async function verifyAuthToken(token: string): Promise<AuthTokenPayload> {
  const { payload } = await jwtVerify(token, getJwtSecret());
  if (!payload.sub || (payload.role !== 'ADMIN' && payload.role !== 'USER')) {
    throw new Error('Invalid token payload');
  }
  return {
    sub: payload.sub,
    role: payload.role,
    name: typeof payload.name === 'string' ? payload.name : '',
  };
}
