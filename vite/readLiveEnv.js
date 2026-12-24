import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_API_BASE = 'https://ayurmuni.aimantra.info/';

export const parseDotenv = (content) => {
  const out = {};
  for (const line of String(content || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
};

/** Same precedence as Vite `loadEnv` for a given mode. */
export const envFileStack = (mode = 'development') => {
  const base = ['.env'];
  const modeFiles = mode
    ? ['.env.local', `.env.${mode}`, `.env.${mode}.local`]
    : ['.env.local'];
  return [...base, ...modeFiles];
};

export const readLiveEnv = (rootDir, mode = 'development') => {
  const root = path.resolve(rootDir);
  const merged = {};
  for (const name of envFileStack(mode)) {
    const filePath = path.join(root, name);
    if (!fs.existsSync(filePath)) continue;
    try {
      Object.assign(merged, parseDotenv(fs.readFileSync(filePath, 'utf8')));
    } catch {
      /* unreadable during OneDrive sync */
    }
  }
  return merged;
};

export const readLiveApiTarget = (rootDir, mode = 'development') =>
  String(readLiveEnv(rootDir, mode).VITE_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');

export const readLiveApiBase = (rootDir, mode = 'development') =>
  `${readLiveApiTarget(rootDir, mode)}/`;