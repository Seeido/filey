import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { config } from "../../config.js";
import { createHash, randomBytes } from "node:crypto";
// import * as crypto from "node:crypto";

const JWT_ALGO = "HS256";
const JWT_ISS = "filey-api";

export function createAccessToken(userId: string) {
  const options: SignOptions = {
    expiresIn: "10m",
    algorithm: JWT_ALGO,
    issuer: JWT_ISS,
  };
  const payload: JwtPayload = {
    sub: userId,
  };
  return jwt.sign(payload, config.auth.jwtAccessSecret, options);
}

export function verifyAccessToken(token: string) {
  return jwt.verify(token, config.auth.jwtAccessSecret, {
    algorithms: [JWT_ALGO],
    issuer: JWT_ISS,
  });
}

export function createRefreshToken() {
  return randomBytes(32).toString("base64url");
}

export function storeRefreshTokenHash(token: string, familyId?: string) {
  const hashHexStr = createHash("sha256").update(token).digest("hex");
  // CONTINUE HERE FOR THIS FUNC, insert new token to DB?
}
