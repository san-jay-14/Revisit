import type { RequestHandler } from "express";
import { getQueue, getSummary, getTopicStats } from "../services/stats";

// requireAuth has already set userId on every queue and stats route.
function callerId(userId: string | undefined): string {
  return userId!;
}

export const queueToday: RequestHandler = async (req, res) => {
  res.status(200).json(await getQueue(callerId(req.userId)));
};

export const summary: RequestHandler = async (req, res) => {
  res.status(200).json(await getSummary(callerId(req.userId)));
};

export const topics: RequestHandler = async (req, res) => {
  res.status(200).json(await getTopicStats(callerId(req.userId)));
};
