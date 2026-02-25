import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";

export const studentsRouter = Router();

function buildAttemptsResponse(
  attempts: Array<{
    id: string;
    testId: string;
    scorePercent: number;
    passedCount: number;
    totalTasks: number;
    startedAt: Date | null;
    finishedAt: Date;
    durationSec: number | null;
    test: {
      id: string;
      slug: string;
      title: string;
      modality: string;
    };
    user?: {
      id: string;
      email: string;
      fullName: string;
      role: "STUDENT" | "PROFESSOR";
    };
  }>
) {
  const count = attempts.length;
  const avgScore = count
    ? attempts.reduce((sum, item) => sum + item.scorePercent, 0) / count
    : 0;

  const lastAttempt = attempts[0]
    ? {
        id: attempts[0].id,
        testId: attempts[0].testId,
        testTitle: attempts[0].test.title,
        scorePercent: attempts[0].scorePercent,
        finishedAt: attempts[0].finishedAt,
      }
    : null;

  return {
    stats: {
      count,
      avgScore,
      lastAttempt,
    },
    attempts: attempts.map((attempt) => ({
      id: attempt.id,
      user: attempt.user,
      test: attempt.test,
      scorePercent: attempt.scorePercent,
      passedCount: attempt.passedCount,
      totalTasks: attempt.totalTasks,
      startedAt: attempt.startedAt,
      finishedAt: attempt.finishedAt,
      durationSec: attempt.durationSec,
    })),
  };
}

studentsRouter.get("/me/attempts", requireAuth, requireRole("STUDENT"), async (req, res, next) => {
  try {
    const userId = req.authUser!.userId;

    const attempts = await prisma.testAttempt.findMany({
      where: { userId },
      include: {
        test: {
          select: {
            id: true,
            slug: true,
            title: true,
            modality: true,
          },
        },
      },
      orderBy: {
        finishedAt: "desc",
      },
    });

    return res.status(200).json(buildAttemptsResponse(attempts));
  } catch (error) {
    return next(error);
  }
});

studentsRouter.get("/attempts", requireAuth, requireRole("PROFESSOR"), async (_req, res, next) => {
  try {
    const attempts = await prisma.testAttempt.findMany({
      include: {
        test: {
          select: {
            id: true,
            slug: true,
            title: true,
            modality: true,
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
          },
        },
      },
      orderBy: {
        finishedAt: "desc",
      },
    });

    return res.status(200).json(buildAttemptsResponse(attempts));
  } catch (error) {
    return next(error);
  }
});
