import bcrypt from "bcrypt";
import type { UserRole } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config.js";
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from "../../lib/jwt.js";
import { HttpError } from "../../errors/httpError.js";

const SALT_ROUNDS = 12;

function buildRefreshExpiry(): Date {
  const now = Date.now();
  const ttlMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  return new Date(now + ttlMs);
}

function makeAccessToken(user: { id: string; email: string; role: UserRole }): string {
  return signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
  });
}

function serializeUser(user: { id: string; email: string; role: UserRole; fullName: string }) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
  };
}

export async function loginUser(input: { email: string; password: string }) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !user.isActive) {
    throw new HttpError(401, "Invalid credentials");
  }

  const ok = await bcrypt.compare(input.password, user.passwordHash);
  if (!ok) {
    throw new HttpError(401, "Invalid credentials");
  }

  const refreshToken = generateRefreshToken();
  await prisma.refreshToken.create({
    data: {
      tokenHash: hashRefreshToken(refreshToken),
      userId: user.id,
      expiresAt: buildRefreshExpiry(),
    },
  });

  return {
    accessToken: makeAccessToken(user),
    refreshToken,
    user: serializeUser(user),
  };
}

export async function refreshAccessToken(rawToken: string) {
  const tokenHash = hashRefreshToken(rawToken);
  const dbToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!dbToken || dbToken.revokedAt || dbToken.expiresAt < new Date() || !dbToken.user.isActive) {
    throw new HttpError(401, "Invalid refresh token");
  }

  await prisma.refreshToken.update({
    where: { id: dbToken.id },
    data: { revokedAt: new Date() },
  });

  const nextRefreshToken = generateRefreshToken();
  await prisma.refreshToken.create({
    data: {
      tokenHash: hashRefreshToken(nextRefreshToken),
      userId: dbToken.user.id,
      expiresAt: buildRefreshExpiry(),
    },
  });

  return {
    accessToken: makeAccessToken(dbToken.user),
    refreshToken: nextRefreshToken,
    user: serializeUser(dbToken.user),
  };
}

export async function logoutUser(rawToken: string | undefined) {
  if (!rawToken) return;

  const tokenHash = hashRefreshToken(rawToken);
  await prisma.refreshToken.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}
