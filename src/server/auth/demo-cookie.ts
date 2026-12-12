import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const g = globalThis as typeof globalThis & { __vtvDemoSecret?: string };

function secret(): string {
  // Sin secreto configurado se genera uno por proceso (las sesiones demo
  // caducan al reiniciar, igual que la base demo).
  return process.env.DEMO_SESSION_SECRET ?? (g.__vtvDemoSecret ??= randomBytes(32).toString("hex"));
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export function encodeDemoSession(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: Date.now() })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeDemoSession(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { sub, iat } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { sub: string; iat: number };
    if (Date.now() - iat > 12 * 60 * 60 * 1000) return null; // jornada de 12 h
    return sub;
  } catch {
    return null;
  }
}
