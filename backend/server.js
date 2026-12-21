import app from './app.js';
import { config } from './config/env.js';
import {
  connectDatabase,
  disconnectDatabase
} from './config/database.js';

let server;

async function start() {
  try {
    await connectDatabase();

    server = app.listen(config.PORT, '0.0.0.0', () => {
      console.log('');
      console.log('====================================');
      console.log('       ARTVERSE GLOBAL');
      console.log('====================================');
      console.log(`Environment: ${config.NODE_ENV}`);
      console.log(`Port: ${config.PORT}`);
      console.log(`API: http://localhost:${config.PORT}/api/v1`);
      console.log(`Health: http://localhost:${config.PORT}/api/v1/health`);
      console.log('Status: OPERATIONAL');
      console.log('====================================');
    });
  } catch (error) {
    console.error('[ARTVERSE STARTUP FAILED]', error.message);
    process.exitCode = 1;
  }
}

async function shutdown(signal) {
  console.log(`[ARTVERSE] ${signal} received. Shutting down...`);

  if (server) {
    await new Promise(resolve => server.close(resolve));
  }

  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

await start();
