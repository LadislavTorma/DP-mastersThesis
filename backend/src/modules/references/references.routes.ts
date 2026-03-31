import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { HttpError } from "../../errors/httpError.js";
import {
  importReferencesBodySchema,
  referenceModuleSchema,
  upsertReferenceBodySchema,
} from "./references.schemas.js";

export const referencesRouter = Router();

function parseModule(moduleRaw: unknown) {
  const parsed = referenceModuleSchema.safeParse(moduleRaw);
  if (!parsed.success) {
    throw new HttpError(400, "Invalid reference module type");
  }
  return parsed.data;
}

referencesRouter.get("/:moduleType/:testId", requireAuth, async (req, res, next) => {
  try {
    const moduleType = parseModule(req.params.moduleType);
    const { testId } = req.params;

    const rows = await prisma.testReference.findMany({
      where: { moduleType, testId },
      orderBy: [{ caseId: "asc" }, { taskId: "asc" }],
    });

    const references: Record<string, Record<string, unknown>> = {};
    for (const row of rows) {
      if (!references[row.caseId]) references[row.caseId] = {};
      references[row.caseId][row.taskId] = row.payloadJson as unknown;
    }

    return res.status(200).json({ references });
  } catch (error) {
    return next(error);
  }
});

referencesRouter.get(
  "/:moduleType/:testId/:caseId/:taskId",
  requireAuth,
  async (req, res, next) => {
    try {
      const moduleType = parseModule(req.params.moduleType);
      const { testId, caseId, taskId } = req.params;

      const row = await prisma.testReference.findUnique({
        where: {
          moduleType_testId_caseId_taskId: {
            moduleType,
            testId,
            caseId,
            taskId,
          },
        },
      });

      return res.status(200).json({ reference: (row?.payloadJson as unknown) ?? null });
    } catch (error) {
      return next(error);
    }
  }
);

referencesRouter.put(
  "/:moduleType/:testId/:caseId/:taskId",
  requireAuth,
  requireRole("PROFESSOR"),
  validateBody(upsertReferenceBodySchema),
  async (req, res, next) => {
    try {
      const moduleType = parseModule(req.params.moduleType);
      const { testId, caseId, taskId } = req.params;

      const row = await prisma.testReference.upsert({
        where: {
          moduleType_testId_caseId_taskId: {
            moduleType,
            testId,
            caseId,
            taskId,
          },
        },
        create: {
          moduleType,
          testId,
          caseId,
          taskId,
          payloadJson: req.body.payload as Prisma.InputJsonValue,
          createdByUserId: req.authUser!.userId,
        },
        update: {
          payloadJson: req.body.payload as Prisma.InputJsonValue,
          createdByUserId: req.authUser!.userId,
        },
      });

      return res.status(200).json({
        reference: row.payloadJson,
        updatedAt: row.updatedAt,
      });
    } catch (error) {
      return next(error);
    }
  }
);

referencesRouter.delete(
  "/:moduleType/:testId",
  requireAuth,
  requireRole("PROFESSOR"),
  async (req, res, next) => {
    try {
      const moduleType = parseModule(req.params.moduleType);
      const { testId } = req.params;

      const result = await prisma.testReference.deleteMany({
        where: { moduleType, testId },
      });

      return res.status(200).json({ ok: true, deletedCount: result.count });
    } catch (error) {
      return next(error);
    }
  }
);

referencesRouter.post(
  "/:moduleType/:testId/import",
  requireAuth,
  requireRole("PROFESSOR"),
  validateBody(importReferencesBodySchema),
  async (req, res, next) => {
    try {
      const moduleType = parseModule(req.params.moduleType);
      const { testId } = req.params;
      const references = req.body.references as Record<string, Record<string, unknown>>;

      await prisma.$transaction(async (tx) => {
        await tx.testReference.deleteMany({ where: { moduleType, testId } });

        const rows: Array<{
          moduleType: typeof moduleType;
          testId: string;
          caseId: string;
          taskId: string;
          payloadJson: Prisma.InputJsonValue;
          createdByUserId: string;
        }> = [];

        for (const [caseId, tasks] of Object.entries(references)) {
          for (const [taskId, payload] of Object.entries(tasks ?? {})) {
            rows.push({
              moduleType,
              testId,
              caseId,
              taskId,
              payloadJson: payload as Prisma.InputJsonValue,
              createdByUserId: req.authUser!.userId,
            });
          }
        }

        if (rows.length) {
          await tx.testReference.createMany({ data: rows });
        }
      });

      return res.status(200).json({ ok: true });
    } catch (error) {
      return next(error);
    }
  }
);
