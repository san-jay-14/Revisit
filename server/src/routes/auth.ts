import { Router } from "express";
import type { Config } from "../config/env";
import { createAuthController } from "../controllers/auth";
import { requireAuth } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { loginSchema, registerSchema } from "../schemas/auth";

export function createAuthRouter(config: Config): Router {
  const controller = createAuthController(config);
  const auth = requireAuth(config.JWT_SECRET);

  const router = Router();
  router.post("/register", validate(registerSchema), controller.register);
  router.post("/login", validate(loginSchema), controller.login);
  router.post("/logout", auth, controller.logout);
  router.get("/me", auth, controller.me);
  return router;
}
