import { z } from "zod";
import { ReferenceModule } from "@prisma/client";

export const referenceModuleSchema = z.nativeEnum(ReferenceModule);

export const upsertReferenceBodySchema = z.object({
  payload: z.record(z.any()),
});

export const importReferencesBodySchema = z.object({
  references: z.record(z.record(z.any())),
});
