import { Router } from "express";
import type { Config } from "../config/env";
import * as controller from "../controllers/stats";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { noQuerySchema } from "../schemas/stats";

export function createStatsRouter(config: Config): Router {
  const noQuery = validate(noQuerySchema, "query");

  const router = Router();
  router.use(requireAuth(config.JWT_SECRET));
  router.get("/summary", noQuery, controller.summary);
  router.get("/topics", noQuery, controller.topics);
  return router;
}
