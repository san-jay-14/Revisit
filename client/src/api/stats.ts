import { request } from "./http";
import type { QueueItem, Summary, TopicStat } from "./types";

export async function getQueue(): Promise<QueueItem[]> {
  const { items } = await request<{ items: QueueItem[] }>("GET", "/queue/today");
  return items;
}

export function getSummary(): Promise<Summary> {
  return request<Summary>("GET", "/stats/summary");
}

export async function getTopics(): Promise<TopicStat[]> {
  const { items } = await request<{ items: TopicStat[] }>("GET", "/stats/topics");
  return items;
}
