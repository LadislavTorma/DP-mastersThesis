import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { testsRouter } from "./modules/tests/tests.routes.js";
import { studentsRouter } from "./modules/students/students.routes.js";
import { referencesRouter } from "./modules/references/references.routes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { requireAuth } from "./middleware/auth.js";
import { prisma } from "./lib/prisma.js";

const app = express();

app.use(
  cors({
    origin: env.FRONTEND_ORIGIN,
    credentials: true,
  })
);
// Reference payloads can include composite screenshots (base64), so keep a higher body limit.
app.use(express.json({ limit: "20mb" }));
app.use(cookieParser());

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true });
});

app.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.userId },
      select: {
        id: true,
        email: true,
        role: true,
        fullName: true,
      },
    });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ user });
  } catch (error) {
    return next(error);
  }
});

app.use("/auth", authRouter);
app.use("/tests", testsRouter);
app.use("/students", studentsRouter);
app.use("/references", referencesRouter);

app.use(errorHandler);

app.listen(env.PORT, () => {
  console.log(`Backend running on http://localhost:${env.PORT}`);
});
