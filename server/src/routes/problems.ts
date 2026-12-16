import { Router } from "express";
import type { Config } from "../config/env";
import * as controller from "../controllers/problems";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { createProblemSchema, listQuerySchema, problemIdSchema, updateProblemSchema } from "../schemas/problems";

export function createProblemsRouter(config: Config): Router {
  const validId = validate(problemIdSchema, "params");

  const router = Router();
  router.use(requireAuth(config.JWT_SECRET));
  router.get("/", validate(listQuerySchema, "query"), controller.list);
  router.post("/", validate(createProblemSchema), controller.create);
  router.get("/:id", validId, controller.get);
  router.patch("/:id", validId, validate(updateProblemSchema), controller.update);
  router.delete("/:id", validId, controller.remove);
  return router;
}
