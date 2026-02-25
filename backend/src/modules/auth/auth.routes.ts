import { type Response, Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config.js";
import { validateBody } from "../../middleware/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { HttpError } from "../../errors/httpError.js";
import { loginBodySchema, refreshBodySchema } from "./auth.schemas.js";
import { loginUser, logoutUser, refreshAccessToken } from "./auth.service.js";

export const authRouter = Router();

const REFRESH_COOKIE_NAME = "refreshToken";

function setRefreshCookie(res: Response, refreshToken: string) {
  const maxAge = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
  });
}

authRouter.post("/login", validateBody(loginBodySchema), async (req, res, next) => {
  try {
    const result = await loginUser(req.body);
    setRefreshCookie(res, result.refreshToken);
    return res.status(200).json({
      accessToken: result.accessToken,
      user: result.user,
    });
  } catch (error) {
    return next(error);
  }
});

authRouter.post("/refresh", validateBody(refreshBodySchema), async (req, res, next) => {
  try {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const bodyToken = req.body.refreshToken as string | undefined;
    const token = bodyToken ?? cookieToken;

    if (!token) {
      throw new HttpError(401, "Missing refresh token");
    }

    const result = await refreshAccessToken(token);
    setRefreshCookie(res, result.refreshToken);
    return res.status(200).json({
      accessToken: result.accessToken,
      user: result.user,
    });
  } catch (error) {
    return next(error);
  }
});

authRouter.post("/logout", async (req, res, next) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await logoutUser(token);
    clearRefreshCookie(res);
    return res.status(200).json({ ok: true });
  } catch (error) {
    return next(error);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const userId = req.authUser!.userId;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        fullName: true,
      },
    });

    if (!user) {
      throw new HttpError(404, "User not found");
    }

    return res.status(200).json({ user });
  } catch (error) {
    return next(error);
  }
});
