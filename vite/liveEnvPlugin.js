import fs from 'node:fs';
import path from 'node:path';
import { envFileStack, readLiveApiBase, readLiveApiTarget } from './readLiveEnv.js';

const DEV_ENV_PATH = '/__ayurmuni/dev-env.json';
const WATCH_MS = 250;

/**
 * Live `.env` for dev: read from disk on each request, notify client via fs.watchFile (OneDrive-safe).
 * Pair with `server.watch.ignored` for `.env*` so Vite does not full-restart the server.
 */
export function liveEnvPlugin(rootDir) {
  const root = path.resolve(rootDir);
  const watchFiles = () =>
    envFileStack('development')
      .map((name) => path.join(root, name))
      .filter((p) => fs.existsSync(p));

  return {
    name: 'ayurmuni-live-env',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0];
        if (url !== DEV_ENV_PATH || req.method !== 'GET') {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(
          JSON.stringify({
            VITE_API_BASE: readLiveApiBase(root, server.config.mode),
          }),
        );
      });

      const notify = () => {
        server.ws.send({ type: 'custom', event: 'ayurmuni:env-changed' });
      };

      const watchers = [];
      const attachWatch = (filePath) => {
        fs.watchFile(filePath, { interval: WATCH_MS }, (curr, prev) => {
          if (curr.mtimeMs === prev.mtimeMs && curr.size === prev.size) return;
          notify();
        });
        watchers.push(filePath);
      };

      watchFiles().forEach(attachWatch);

      const rescan = () => {
        for (const filePath of watchers) fs.unwatchFile(filePath);
        watchers.length = 0;
        watchFiles().forEach(attachWatch);
      };

      server.watcher.on('add', (file) => {
        if (!envFileStack('development').some((name) => file.endsWith(name))) return;
        rescan();
        notify();
      });
    },
  };
}

export const resolveApiTarget = (rootDir, mode) => readLiveApiTarget(rootDir, mode);