import { describe, expect, it } from "vitest";
import {
  createAccessToken,
  JWT_ALGO,
  JWT_EXP,
  JWT_ISS,
  verifyAccessToken,
} from "./auth.tokens.js";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { config } from "../../config.js";
import { AppError } from "../../lib/errors.js";

type TokenOverrides = {
  payload?: JwtPayload;
  secret?: string;
  options?: SignOptions;
};

function signTestToken({ payload, secret, options }: TokenOverrides = {}) {
  const userId = "123456";
  const defaultPayload: JwtPayload = {
    sub: userId,
  };
  const defaultOptions: SignOptions = {
    expiresIn: JWT_EXP,
    algorithm: JWT_ALGO,
    issuer: JWT_ISS,
  };
  payload = { ...defaultPayload, ...payload };
  secret = secret ?? config.auth.jwtAccessSecret;
  options = { ...defaultOptions, ...options };
  return jwt.sign(payload, secret, options);
}

function expectUnauthorized(fn: () => unknown) {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(AppError);
  expect(caught).toMatchObject({
    kind: "unauthorized",
    message: "Invalid or expired token",
  });
}

describe("Create and verify JWT access tokens", () => {
  it("returns object containing user id when used correctly", () => {
    const userId = "123456";
    const token = createAccessToken(userId);
    const result = verifyAccessToken(token);
    expect(result.userId).toBe(userId);
  });

  it("throws on bad token (wrong secret)", () => {
    const token = signTestToken({ secret: "wrongSecretMuahaha" });

    expectUnauthorized(() => verifyAccessToken(token));
  });

  it("throws on bad token (expired)", () => {
    const token = signTestToken({ options: { expiresIn: "0ms" } });

    expectUnauthorized(() => verifyAccessToken(token));
  });

  it("throws on bad token (wrong algo)", () => {
    const token = signTestToken({ options: { algorithm: "HS512" } });

    expectUnauthorized(() => verifyAccessToken(token));
  });

  it("throws on bad token (wrong issuer)", () => {
    const token = signTestToken({ options: { issuer: "differentIssuer" } });

    expectUnauthorized(() => verifyAccessToken(token));
  });

  it("throws on a missing sub in the payload", () => {
    const payload: JwtPayload = {
      sub: undefined,
    };
    const token = signTestToken({ payload });

    expectUnauthorized(() => verifyAccessToken(token));
  });

  it("throws on a string instead of access token", () => {
    expectUnauthorized(() => verifyAccessToken("stringNotJwt"));
  });

  it("throws on a tampered access token", () => {
    const tokenA = createAccessToken("123456");
    const tokenB = createAccessToken("654321");
    const arrTokenA = tokenA.split(".");
    const arrTokenB = tokenB.split(".");

    arrTokenA[1] = arrTokenB[1];
    const forgedToken = arrTokenA.join(".");

    expectUnauthorized(() => verifyAccessToken(forgedToken));
  });
});
