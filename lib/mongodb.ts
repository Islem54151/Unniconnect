import mongoose from 'mongoose';
import type { MongoMemoryServer, MongoMemoryReplSet } from 'mongodb-memory-server';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  memoryServer?: MongoMemoryServer | MongoMemoryReplSet;
  migrated?: boolean;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache || { conn: null, promise: null };

if (!global.mongooseCache) {
  global.mongooseCache = cached;
}

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      serverSelectionTimeoutMS: 3000,
    };

    const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/uniconnectdb';

    cached.promise = (async () => {
      try {
        const m = await mongoose.connect(uri, opts);
        console.log(`[MongoDB] Connected to database: ${uri.replace(/\/\/.*@/, '//***@')}`);
        return m;
      } catch (err) {
        console.warn(`[MongoDB] Could not connect to ${uri}: ${(err as Error).message}. Initializing development in-memory MongoDB...`);
        try {
          const { MongoMemoryServer: MemoryServer, MongoMemoryReplSet: MemoryReplSet } = await import(
            'mongodb-memory-server'
          );
          if (!cached.memoryServer) {
            // A single-node replica set enables change streams (real-time notifications).
            // Set MONGODB_MEMORY_REPLSET=false to use a standalone server (polling fallback).
            cached.memoryServer =
              process.env.MONGODB_MEMORY_REPLSET === 'false'
                ? await MemoryServer.create()
                : await MemoryReplSet.create({ replSet: { count: 1 } });
          }
          const memoryUri = cached.memoryServer.getUri('uniconnect');
          console.log(`[MongoDB] In-memory MongoDB ready at ${memoryUri}`);
          const m = await mongoose.connect(memoryUri, opts);
          return m;
        } catch (memErr) {
          console.error('[MongoDB] Failed to start in-memory MongoDB:', memErr);
          throw memErr;
        }
      }
    })();
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  if (!cached.migrated) {
    cached.migrated = true;
    const { runMigrations } = await import('./migrations');
    await runMigrations();
  }

  return cached.conn;
}

export default connectToDatabase;
