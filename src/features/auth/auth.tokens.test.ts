import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  JWT_ALGO,
  JWT_EXP,
  JWT_ISS,
  REFRESH_TOKEN_TTL_IN_MS,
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
    const { token } = createAccessToken(userId);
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
    const tokenA = createAccessToken("123456").token;
    const tokenB = createAccessToken("654321").token;
    const arrTokenA = tokenA.split(".");
    const arrTokenB = tokenB.split(".");

    arrTokenA[1] = arrTokenB[1];
    const forgedToken = arrTokenA.join(".");

    expectUnauthorized(() => verifyAccessToken(forgedToken));
  });
});

describe("Create and hash refresh tokens", () => {
  const TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;
  const UUID_V4_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  afterEach(() => vi.useRealTimers());

  it("returns a refresh token with the correct shape", () => {
    const { token } = createRefreshToken();

    expect(token).toMatch(TOKEN_REGEX);
  });

  it("returns new valid family id alongside token when one isn't provided", () => {
    const { familyId } = createRefreshToken();

    expect(familyId).toMatch(UUID_V4_REGEX);
  });

  it("returns refresh token with the same family id provided", () => {
    const familyId = "c887a197-2fe9-4184-a087-cebf9cb35372";
    const token = createRefreshToken(familyId);

    expect(token.familyId).toBe(familyId);
  });

  it("sets expiry date of new refresh token correctly", () => {
    vi.useFakeTimers();

    const now = new Date("2026-01-01T12:00:00Z");
    vi.setSystemTime(now);

    const { expiresAt } = createRefreshToken();

    expect(expiresAt.getTime()).toBe(now.getTime() + REFRESH_TOKEN_TTL_IN_MS);
  });

  it("returns correct hash (sha256 32 bytes)", () => {
    const abcHexHash = hashRefreshToken("abc").toString("hex");
    const knownAbcHexHash =
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"; // for SHA256

    expect(abcHexHash).toBe(knownAbcHexHash);

    const { token } = createRefreshToken();
    const hash = hashRefreshToken(token);

    expect(hash).toHaveLength(32);
  });

  it("produces the same hash for the same token and different hashes for different tokens", () => {
    const { token } = createRefreshToken();
    const tokenAHash = hashRefreshToken(token);
    const alsoTokenAHash = hashRefreshToken(token);

    expect(tokenAHash).toEqual(alsoTokenAHash);

    const hashB = hashRefreshToken(createRefreshToken().token);
    const hashC = hashRefreshToken(createRefreshToken().token);

    expect(hashB).not.toEqual(hashC);
  });
});
