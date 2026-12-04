import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { getOrCreateUser } from '../db/users.ts';
import { getAdminAuth } from '../lib/firebase-admin.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUser;
}

const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const SESSION_PREFIX = 'lx1.';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface SessionPayload {
  uid: string;
  email: string;
  name?: string;
  exp: number;
}

export function createSessionToken(payload: {
  uid: string;
  email: string;
  displayName?: string;
}): string {
  const body: SessionPayload = {
    uid: payload.uid,
    email: payload.email,
    name: payload.displayName,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${SESSION_PREFIX}${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith(SESSION_PREFIX)) return null;
  const rest = token.slice(SESSION_PREFIX.length);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = rest.slice(0, dotIdx);
  const providedSig = rest.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed?.uid || !parsed?.email || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Unauthorized: Missing bearer token',
      errorCode: 'ERR_MISSING_AUTH_TOKEN',
      exceptionClass: 'AuthenticationRequiredError',
    });
  }

  const token = authHeader.split('Bearer ')[1];

  const localSession = verifySessionToken(token);
  if (localSession) {
    try {
      const dbUser = await getOrCreateUser(
        localSession.uid,
        localSession.email,
        localSession.name
      );
      req.dbUser = dbUser;
      return next();
    } catch (error) {
      console.error('Error hydrating local session user:', error);
      return res.status(500).json({
        error: 'Unable to load user profile.',
        errorCode: 'ERR_LEDGER_INTERNAL',
      });
    }
  }

  try {
    const decodedToken = await getAdminAuth().verifyIdToken(token);
    req.user = decodedToken;

    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || `${decodedToken.uid}@ledgerx.local`,
      typeof decodedToken.name === 'string' ? decodedToken.name : undefined
    );
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Error verifying authentication token:', error);
    return res.status(401).json({
      error: 'Unauthorized: Invalid or expired authentication token',
      errorCode: 'ERR_INVALID_AUTH_TOKEN',
      exceptionClass: 'InvalidAuthTokenError',
    });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({
        error: 'Unauthorized: User context not initialized',
        errorCode: 'ERR_MISSING_AUTH_TOKEN',
      });
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      return res.status(403).json({
        error: `Forbidden: Requires role [${allowedRoles.join(', ')}]`,
        errorCode: 'ERR_ROLE_FORBIDDEN',
        exceptionClass: 'UnauthorizedAccountAccessError',
      });
    }
    next();
  };
};
