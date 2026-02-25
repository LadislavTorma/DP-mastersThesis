import { z } from "zod";

export const createAttemptBodySchema = z.object({
  scorePercent: z.number().min(0).max(100),
  passedCount: z.number().int().min(0),
  totalTasks: z.number().int().min(1),
  startedAt: z.string().datetime().optional(),
  finishedAt: z.string().datetime().optional(),
  durationSec: z.number().int().min(0).optional(),
  summary: z.record(z.any()).optional(),
});
