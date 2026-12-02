import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

// The project keeps a single .env at the repository root. When npm runs a
// workspace script the cwd is server/, so check both locations.
const cwdEnv = path.resolve(process.cwd(), '.env');
const parentEnv = path.resolve(process.cwd(), '..', '.env');
if (fs.existsSync(parentEnv)) dotenv.config({ path: parentEnv });
if (fs.existsSync(cwdEnv) && cwdEnv !== parentEnv) dotenv.config({ path: cwdEnv });

function str(name: string, fallback = ''): string {
  return (process.env[name] ?? fallback).trim();
}

function num(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

export const env = {
  nodeEnv: str('NODE_ENV', 'development'),
  isProduction: str('NODE_ENV', 'development') === 'production',
  port: num('PORT', 5174),
  clientOrigin: str('CLIENT_ORIGIN', 'http://localhost:5173'),
  geminiApiKey: str('GEMINI_API_KEY'),
  geminiModel: str('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
  firebaseServiceAccountJson: str('FIREBASE_SERVICE_ACCOUNT_JSON'),
  firebaseServiceAccountFile: str('FIREBASE_SERVICE_ACCOUNT_FILE'),
  firebaseProjectId: str('FIREBASE_PROJECT_ID'),
  firebaseClientEmail: str('FIREBASE_CLIENT_EMAIL'),
  firebasePrivateKey: str('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n'),
  vapidPublicKey: str('VAPID_PUBLIC_KEY'),
  vapidPrivateKey: str('VAPID_PRIVATE_KEY'),
  vapidSubject: str('VAPID_SUBJECT', 'mailto:wellness@example.com'),
  usdaApiKey: str('USDA_API_KEY'),
  pushStorePath: str('PUSH_STORE_PATH', './data/push-store.json'),
};

export const capabilities = {
  ai: Boolean(env.geminiApiKey),
  firebaseClient: Boolean(str('VITE_FIREBASE_API_KEY') && str('VITE_FIREBASE_PROJECT_ID')),
  firebaseAdmin: Boolean(
    env.firebaseServiceAccountJson ||
      env.firebaseServiceAccountFile ||
      (env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey),
  ),
  webPush: Boolean(env.vapidPublicKey && env.vapidPrivateKey),
  usda: Boolean(env.usdaApiKey),
};
