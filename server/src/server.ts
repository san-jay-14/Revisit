import mongoose from "mongoose";
import { app } from "./app";
import { loadConfig } from "./config/env";

async function start(): Promise<void> {
  const config = loadConfig();
  await mongoose.connect(config.MONGODB_URI);
  app.listen(config.PORT, () => {
    console.log(`Server listening on port ${config.PORT}`);
  });
}

start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
