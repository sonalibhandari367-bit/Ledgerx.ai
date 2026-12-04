import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { type Auth, getAuth } from 'firebase-admin/auth';

function resolveProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (existsSync(cfgPath)) {
      const parsed = JSON.parse(readFileSync(cfgPath, 'utf-8')) as {
        projectId?: string;
      };
      if (parsed?.projectId) return parsed.projectId;
    }
  } catch {
    // ignore filesystem lookup failures in bundled serverless runtimes
  }
  return 'juicy-zucchini-4drm3';
}

let cachedAuth: Auth | null = null;

export function getAdminAuth(): Auth {
  if (!cachedAuth) {
    if (!getApps().length) {
      initializeApp({ projectId: resolveProjectId() });
    }
    cachedAuth = getAuth();
  }
  return cachedAuth;
}
