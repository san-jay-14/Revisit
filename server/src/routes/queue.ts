import { Router } from "express";
import type { Config } from "../config/env";
import * as controller from "../controllers/stats";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { noQuerySchema } from "../schemas/stats";

export function createQueueRouter(config: Config): Router {
  const router = Router();
  router.use(requireAuth(config.JWT_SECRET));
  router.get("/today", validate(noQuerySchema, "query"), controller.queueToday);
  return router;
}
