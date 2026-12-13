import { createApp } from './app';
import { connectDatabase } from './config/database';
import { env } from './config/env';

async function bootstrap() {
  await connectDatabase();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(
      `[PatchTrail API] Running on http://localhost:${env.port} (AI mode: ${env.aiProvider}, GitHub token: ${
        env.githubToken ? 'configured' : 'public-unauthenticated'
      })`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[PatchTrail API] Failed to start:', err);
  process.exit(1);
});
