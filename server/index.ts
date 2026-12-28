import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { apiRouter } from './routes/api.js';

export function createApp() {
  const app = express();

  // Trust proxy for Cloud Run IP-based rate limiting in later phases
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter);

  // Serve generated real sample PDFs so sample buttons can fetch and upload them through the exact same pipeline
  if (fs.existsSync(config.samplesDir)) {
    app.use('/samples', express.static(config.samplesDir));
  }

  // Serve built React frontend in single-container / production mode
  if (fs.existsSync(config.clientDistDir)) {
    app.use(express.static(config.clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/samples')) {
        next();
        return;
      }
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  }

  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('Unhandled server error:', err.message);
      res.status(500).json({ error: 'Unexpected server error.' });
    }
  );

  return app;
}

const currentFile = path.resolve(fileURLToPath(import.meta.url));
const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectRun = entryFile.toLowerCase() === currentFile.toLowerCase();

if (isDirectRun) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`PayGuard server listening on http://localhost:${config.port}`);
  });
}
