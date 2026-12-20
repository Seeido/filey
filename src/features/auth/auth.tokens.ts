import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { config } from "../../config.js";
import { AppError } from "../../lib/errors.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";

export const JWT_EXP = 600; // seconds
export const JWT_ALGO = "HS256";
export const JWT_ISS = "filey-api";

export const REFRESH_TOKEN_TTL_IN_MS = 7 * 24 * 60 * 60 * 1000;

export function createAccessToken(userId: string) {
  const options: SignOptions = {
    expiresIn: JWT_EXP,
    algorithm: JWT_ALGO,
    issuer: JWT_ISS,
  };
  const payload: JwtPayload = {
    sub: userId,
  };
  const token = jwt.sign(payload, config.auth.jwtAccessSecret, options);
  return { token, expiresIn: JWT_EXP };
}

// Simple helper because I prefer not to type anything twice
const unauthorized = () =>
  new AppError("unauthorized", "Invalid or expired token");

export function verifyAccessToken(token: string) {
  let payload;
  try {
    payload = jwt.verify(token, config.auth.jwtAccessSecret, {
      algorithms: [JWT_ALGO],
      issuer: JWT_ISS,
    });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      throw unauthorized();
    }
    throw error;
  }

  if (typeof payload !== "object" || typeof payload.sub !== "string") {
    throw unauthorized();
  }

  return { userId: payload.sub };
}

export function createRefreshToken(familyId?: string) {
  const token = randomBytes(32).toString("base64url");
  const newFamilyId = familyId ?? randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_IN_MS);

  return { token, expiresAt, familyId: newFamilyId };
}

export function hashRefreshToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}
