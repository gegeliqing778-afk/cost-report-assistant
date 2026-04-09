import express from 'express';
import cors from 'cors';
import path from 'path';
import { initDatabase } from './db/schema';
import uploadRoutes from './routes/upload';
import outputRoutes from './routes/output';
import historyRoutes from './routes/history';
import projectRoutes from './routes/projects';
import synonymRoutes from './routes/synonyms';
import settingsRoutes from './routes/settings';
import feishuRoutes from './routes/feishu';

const PORT = 3001;

async function main() {
  // Initialize database
  await initDatabase();

  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  // Static files for downloads
  app.use('/storage', express.static(path.resolve(__dirname, '../../storage')));

  // API Routes
  app.use('/api/upload', uploadRoutes);
  app.use('/api/output', outputRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/projects', projectRoutes);
  app.use('/api/synonyms', synonymRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/feishu', feishuRoutes);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

main().catch(console.error);
