import dns from 'dns';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from './env';

let memoryServer: MongoMemoryServer | null = null;
let dbMode: 'mongodb' | 'in-memory' = 'mongodb';
let listenersAttached = false;

export function getDatabaseMode(): 'mongodb' | 'in-memory' {
  return dbMode;
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function normalizeMongoUri(rawUri: string): string {
  let trimmed = rawUri.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  const protoMatch = trimmed.match(/^(mongodb(?:\+srv)?):\/\/(.*)$/);
  if (!protoMatch) {
    throw new Error(
      'Invalid MONGODB_URI format. Expected URI starting with mongodb:// or mongodb+srv://'
    );
  }

  const [, protocol, rest] = protoMatch;
  const lastAt = rest.lastIndexOf('@');
  if (lastAt === -1) {
    return trimmed;
  }

  const authPart = rest.slice(0, lastAt);
  const hostAndRest = rest.slice(lastAt + 1);
  const colonIdx = authPart.indexOf(':');
  if (colonIdx === -1) {
    const encodedUser = encodeURIComponent(safeDecode(authPart.trim()));
    return `${protocol}://${encodedUser}@${hostAndRest}`;
  }

  const username = safeDecode(authPart.slice(0, colonIdx).trim());
  const password = safeDecode(authPart.slice(colonIdx + 1).trim());
  return `${protocol}://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${hostAndRest}`;
}

function extractSafeHostAndDb(uri: string): { host: string; dbName: string } {
  const afterAt = uri.includes('@') ? uri.slice(uri.lastIndexOf('@') + 1) : uri.replace(/^mongodb(?:\+srv)?:\/\//, '');
  const [hostPath] = afterAt.split('?');
  const slashIdx = hostPath.indexOf('/');
  const host = slashIdx >= 0 ? hostPath.slice(0, slashIdx) : hostPath;
  const dbName = slashIdx >= 0 ? hostPath.slice(slashIdx + 1) || '(default)' : '(default)';
  return { host, dbName };
}

function ensureSrvDnsResolver(uri: string): void {
  if (!uri.startsWith('mongodb+srv://')) return;
  const servers = dns.getServers();
  const onlyLoopback =
    servers.length === 0 ||
    servers.every((s) => s === '127.0.0.1' || s === '::1' || s.startsWith('127.'));
  if (onlyLoopback) {
    dns.setServers(['1.1.1.1', '8.8.8.8']);
    console.log('[DB] Configured public DNS fallback (1.1.1.1, 8.8.8.8) for mongodb+srv SRV lookup');
  }
}

function attachConnectionListeners(): void {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('disconnected', () => {
    console.warn('[DB] MongoDB connection disconnected');
  });

  mongoose.connection.on('error', (err) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[DB] MongoDB connection error:', msg);
  });
}

function buildSafeConnectionError(err: unknown, host: string): Error {
  const anyErr = err as { name?: string; code?: string | number; message?: string; reason?: { type?: string } };
  const msg = anyErr?.message || String(err);
  const code = anyErr?.code;
  const topologyType = anyErr?.reason?.type;

  if (code === 8000 || /bad auth|authentication failed/i.test(msg)) {
    return new Error(
      `MongoDB Atlas authentication failed for host "${host}". Verify the database username, password (percent-encoded if using special characters), and user permissions in MONGODB_URI.`
    );
  }
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || /querySrv/i.test(msg)) {
    return new Error(
      `MongoDB SRV/DNS lookup failed for "${host}" (${code || 'DNS_ERROR'}). Verify cluster hostname, internet connectivity, and DNS resolution.`
    );
  }
  if (
    anyErr?.name === 'MongoServerSelectionError' ||
    topologyType === 'ReplicaSetNoPrimary' ||
    /ReplicaSetNoPrimary|Server selection timed out/i.test(msg)
  ) {
    return new Error(
      `MongoDB server selection failed for "${host}" (${topologyType || 'ReplicaSetNoPrimary'}). Check MongoDB Atlas Network Access IP allowlist (e.g. current IP or 0.0.0.0/0 for dev), cluster status, and firewall/TLS port 27017 access.`
    );
  }
  return new Error(`MongoDB connection failed for "${host}": ${msg}`);
}

export async function connectDatabase(options?: { forceInMemory?: boolean }): Promise<void> {
  mongoose.set('strictQuery', true);
  attachConnectionListeners();

  if (!options?.forceInMemory && env.mongodbUri) {
    const normalizedUri = normalizeMongoUri(env.mongodbUri);
    const { host, dbName } = extractSafeHostAndDb(normalizedUri);
    ensureSrvDnsResolver(normalizedUri);

    const connectOpts: mongoose.ConnectOptions = {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      retryWrites: true,
    };

    try {
      await mongoose.connect(normalizedUri, connectOpts);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (normalizedUri.startsWith('mongodb+srv://') && (code === 'ECONNREFUSED' || code === 'ESERVFAIL')) {
        dns.setServers(['1.1.1.1', '8.8.8.8']);
        try {
          await mongoose.connect(normalizedUri, connectOpts);
        } catch (retryErr) {
          throw buildSafeConnectionError(retryErr, host);
        }
      } else {
        throw buildSafeConnectionError(err, host);
      }
    }

    if (!mongoose.connection.db) {
      throw new Error('MongoDB connected but database handle is unavailable');
    }
    await mongoose.connection.db.admin().ping();
    dbMode = 'mongodb';
    console.log(`[DB] Connected and verified ping to MongoDB (${host}/${dbName})`);
    return;
  }

  if (env.nodeEnv === 'production' && !options?.forceInMemory) {
    throw new Error('MONGODB_URI is required in production mode');
  }

  console.log('[DB] MONGODB_URI not set — starting embedded mongodb-memory-server for local development...');
  memoryServer = await MongoMemoryServer.create({
    instance: { dbName: 'patchtrail' },
  });
  const uri = memoryServer.getUri();
  await mongoose.connect(uri);
  dbMode = 'in-memory';
  console.log('[DB] Connected to embedded MongoDB instance');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
