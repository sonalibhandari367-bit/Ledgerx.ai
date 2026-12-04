import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';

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
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;

    const dbUser = await getOrCreateUser(
      decodedToken.uid,
      decodedToken.email || `${decodedToken.uid}@ledgerx.local`,
      typeof decodedToken.name === 'string' ? decodedToken.name : undefined
    );
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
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
