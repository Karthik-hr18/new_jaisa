import "server-only";
import { Collection, Db, MongoClient, ObjectId } from "mongodb";
import { EventType } from "@/domain/constants";

export type SessionStatus = "in_progress" | "submitted" | "expired";

export interface SessionDoc {
  _id?: ObjectId;
  token: string;
  candidate: {
    name: string;
    email: string;
  };
  status: SessionStatus;
  startedAt: Date;
  expiresAt: Date;
  submittedAt: Date | null;
  code: string;
  late: boolean;
  referencePhoto?: string | null;
}

export interface EventDoc {
  _id?: ObjectId;
  sessionId: ObjectId;
  type: EventType;
  clientTime: Date;
  serverTime: Date;
  data: Record<string, unknown>;
}

const globalForMongo = globalThis as unknown as {
  _mongoClientPromise?: Promise<MongoClient>;
  _mongoIndexesEnsured?: Promise<void>;
};

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri || !uri.trim()) {
    throw new Error("MONGODB_URI environment variable is missing. Set it in .env.local.");
  }
  return uri;
}

function getDbName(): string {
  if (process.env.MONGODB_DB) {
    return process.env.MONGODB_DB;
  }
  return process.env.NODE_ENV === "test" ? "assessment_app_test" : "assessment_app";
}

async function getClient(): Promise<MongoClient> {
  if (!globalForMongo._mongoClientPromise) {
    const client = new MongoClient(getMongoUri());
    globalForMongo._mongoClientPromise = client.connect();
  }
  return globalForMongo._mongoClientPromise;
}

export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<SessionDoc>("sessions").createIndex({ token: 1 }, { unique: true }),
    db.collection<EventDoc>("events").createIndex({ sessionId: 1, serverTime: 1 }),
  ]);
}

export async function getDb(): Promise<Db> {
  const client = await getClient();
  const db = client.db(getDbName());
  if (!globalForMongo._mongoIndexesEnsured) {
    globalForMongo._mongoIndexesEnsured = ensureIndexes(db).catch((err) => {
      globalForMongo._mongoIndexesEnsured = undefined;
      throw err;
    });
  }
  await globalForMongo._mongoIndexesEnsured;
  return db;
}

export async function getCollections(): Promise<{
  sessions: Collection<SessionDoc>;
  events: Collection<EventDoc>;
}> {
  const db = await getDb();
  return {
    sessions: db.collection<SessionDoc>("sessions"),
    events: db.collection<EventDoc>("events"),
  };
}

export async function closeDb(): Promise<void> {
  if (globalForMongo._mongoClientPromise) {
    const client = await globalForMongo._mongoClientPromise;
    await client.close();
    globalForMongo._mongoClientPromise = undefined;
    globalForMongo._mongoIndexesEnsured = undefined;
  }
}
