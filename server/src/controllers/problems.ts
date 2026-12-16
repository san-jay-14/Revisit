import type { RequestHandler } from "express";
import type { ListQuery } from "../schemas/problems";
import {
  createProblem,
  deleteProblem,
  getProblem,
  listProblems,
  logAttempt,
  updateProblem,
} from "../services/problems";

// requireAuth has already set userId on every problems route.
function callerId(userId: string | undefined): string {
  return userId!;
}

export const create: RequestHandler = async (req, res) => {
  const problem = await createProblem(callerId(req.userId), req.body);
  res.status(201).json(problem);
};

export const list: RequestHandler = async (req, res) => {
  const result = await listProblems(callerId(req.userId), res.locals.query as ListQuery);
  res.status(200).json(result);
};

export const get: RequestHandler<{ id: string }> = async (req, res) => {
  const problem = await getProblem(callerId(req.userId), req.params.id);
  res.status(200).json(problem);
};

export const update: RequestHandler<{ id: string }> = async (req, res) => {
  const problem = await updateProblem(callerId(req.userId), req.params.id, req.body);
  res.status(200).json(problem);
};

export const addAttempt: RequestHandler<{ id: string }> = async (req, res) => {
  const problem = await logAttempt(callerId(req.userId), req.params.id, req.body);
  res.status(201).json(problem);
};

export const remove: RequestHandler<{ id: string }> = async (req, res) => {
  await deleteProblem(callerId(req.userId), req.params.id);
  res.status(204).end();
};
