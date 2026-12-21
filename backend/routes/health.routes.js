import { Router } from 'express';
import mongoose from 'mongoose';

const router = Router();

router.get('/', (_req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    platform: 'ARTVERSE GLOBAL',
    service: 'API',
    version: '1.0.0',
    status: databaseConnected ? 'operational' : 'database_disconnected',
    database: databaseConnected ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  });
});

export default router;
