import cookieParser from "cookie-parser";
import express from "express";
import type { Config } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { createAuthRouter } from "./routes/auth";
import { createProblemsRouter } from "./routes/problems";
import { createQueueRouter } from "./routes/queue";
import { createStatsRouter } from "./routes/stats";

export function createApp(config: Config) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", createAuthRouter(config));
  app.use("/api/problems", createProblemsRouter(config));
  app.use("/api/queue", createQueueRouter(config));
  app.use("/api/stats", createStatsRouter(config));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
