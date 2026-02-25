import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { HttpError } from "../../errors/httpError.js";
import { createAttemptBodySchema } from "./tests.schemas.js";

export const testsRouter = Router();

testsRouter.post(
  "/:id/attempts",
  requireAuth,
  requireRole("STUDENT"),
  validateBody(createAttemptBodySchema),
  async (req, res, next) => {
    try {
      const testId = req.params.id;
      const test = await prisma.test.findUnique({ where: { id: testId } });
      if (!test) {
        throw new HttpError(404, "Test not found");
      }

      const finishedAt = req.body.finishedAt ? new Date(req.body.finishedAt) : new Date();
      const startedAt = req.body.startedAt ? new Date(req.body.startedAt) : undefined;

      const attempt = await prisma.testAttempt.create({
        data: {
          userId: req.authUser!.userId,
          testId,
          scorePercent: req.body.scorePercent,
          passedCount: req.body.passedCount,
          totalTasks: req.body.totalTasks,
          startedAt,
          finishedAt,
          durationSec: req.body.durationSec,
          summaryJson: req.body.summary,
        },
      });

      return res.status(201).json({
        attempt: {
          id: attempt.id,
          testId: attempt.testId,
          userId: attempt.userId,
          scorePercent: attempt.scorePercent,
          passedCount: attempt.passedCount,
          totalTasks: attempt.totalTasks,
          finishedAt: attempt.finishedAt,
        },
      });
    } catch (error) {
      return next(error);
    }
  }
);
