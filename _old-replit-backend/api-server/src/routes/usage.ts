import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, aiUsageTable } from "@workspace/db";

const router: IRouter = Router();

type UsageTotals = {
  requests: number;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
};

const EMPTY_TOTALS: UsageTotals = {
  requests: 0,
  promptTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
};

async function getTotals(userId: string, start?: Date): Promise<UsageTotals> {
  const conditions = [eq(aiUsageTable.userId, userId)];
  if (start) conditions.push(gte(aiUsageTable.createdAt, start));

  const [totals] = await db
    .select({
      requests: sql<number>`count(*)::int`,
      promptTokens: sql<number>`coalesce(sum(${aiUsageTable.promptTokens}), 0)::int`,
      outputTokens: sql<number>`coalesce(sum(${aiUsageTable.outputTokens}), 0)::int`,
      totalTokens: sql<number>`coalesce(sum(${aiUsageTable.totalTokens}), 0)::int`,
    })
    .from(aiUsageTable)
    .where(and(...conditions));

  return totals ?? EMPTY_TOTALS;
}

router.get("/usage", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  const [today, allTime, latest] = await Promise.all([
    getTotals(req.user.id, todayStart),
    getTotals(req.user.id),
    db
      .select({ lastUsedAt: sql<Date | null>`max(${aiUsageTable.createdAt})` })
      .from(aiUsageTable)
      .where(eq(aiUsageTable.userId, req.user.id)),
  ]);

  res.json({
    today,
    allTime,
    lastUsedAt: latest[0]?.lastUsedAt ?? null,
    updatedAt: new Date(),
  });
});

export default router;