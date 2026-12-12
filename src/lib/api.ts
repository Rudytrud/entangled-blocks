import { NextResponse } from "next/server";
import { config } from "./config";

export function json(data: unknown, init: ResponseInit & { cache?: string } = {}) {
  const headers = new Headers(init.headers);
  headers.set("cache-control", init.cache ?? "no-store");
  return NextResponse.json(data, { ...init, headers });
}

export function fail(status: number, message: string) {
  return json({ error: message }, { status });
}

export function noDb() {
  return config.hasDatabase ? null : fail(503, "Database is not configured on this deployment.");
}

export function isBase58Address(s: unknown): s is string {
  return typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

export function intParam(s: string | null | undefined): number | null {
  if (s == null || !/^\d{1,9}$/.test(s)) return null;
  return Number(s);
}
