import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import type { Config } from "../config/env";

export const testConfig: Config = {
  PORT: 5000,
  MONGODB_URI: "unused-in-tests",
  JWT_SECRET: "test-secret-longer-than-sixteen",
  NODE_ENV: "test",
};

let memoryServer: MongoMemoryServer | undefined;

export async function startTestDatabase(): Promise<void> {
  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri());
  await mongoose.syncIndexes();
}

export async function stopTestDatabase(): Promise<void> {
  await mongoose.disconnect();
  await memoryServer?.stop();
}

export async function clearCollections(): Promise<void> {
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}
