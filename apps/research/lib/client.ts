"use client";
import { authFlow } from "./auth-methods";
import { isPublishableKey } from "../../../packages/shared-types/src/api-keys";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  canonicalPaperId,
  type SavedPaper,
} from "../../../packages/shared-types/src/web";
import type { Paper } from "../../../packages/shared-types/src/index";
const publishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  publishableKey &&
  isPublishableKey(publishableKey),
);
let client: SupabaseClient | undefined;
export function database() {
  if (!configured)
    throw Error(
      "Authentication is not configured. Set the public Supabase URL and publishable key.",
    );
  const flowType = typeof location === "undefined" ? "implicit" : authFlow(location.pathname,location.search);
  return (client ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    publishableKey!,
    {
      auth: {
        // This is a client-only application. Implicit email links can be opened
        // in the user's mail browser instead of requiring the browser that
        // initiated a PKCE flow to retain its verifier.
        flowType,
        detectSessionInUrl: flowType === "implicit",
        persistSession: true,
        autoRefreshToken: true,
      },
    },
  ));
}
export class ResearchApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const { data } = await database().auth.getSession();
  if (!data.session) throw new ResearchApiError("Sign in to continue.", 401);
  const response = await fetch("/api" + path, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
      ...options.headers,
    },
  });
  if (response.ok) return response.json();
  const result = await response.json().catch(() => null);
  throw new ResearchApiError(
    typeof result?.error === "string" ? result.error : "Request failed.",
    response.status,
    typeof result?.code === "string" ? result.code : undefined,
  );
}
export async function pdfBytes(
  doi: string,
  signal?: AbortSignal,
): Promise<import("./pdf-loading.js").ReaderPDF> {
  const { data } = await database().auth.getSession();

  if (!data.session) throw Error("Sign in to continue.");

  const response = await fetch("/api/v1/pdf?doi=" + encodeURIComponent(doi), {
    method: "GET",
    cache: "no-store",
    signal,
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
    },
  });

  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw Error(result?.error ?? "An accessible PDF could not be retrieved.");
  }

  const { readPDFResponse } = await import("./pdf-loading.js");
  return readPDFResponse(response);
}
export async function allRows<T>(
  table: string,
  filter?: { column: string; value: string },
  columns = "*",
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    let query = database().from(table).select(columns).order("id");
    if (filter) query = query.eq(filter.column, filter.value);
    const { data, error } = await query.range(from, from + 499);
    if (error) throw error;
    rows.push(...(data as unknown as T[]));
    if (data.length < 500) return rows;
  }
}
export async function savedPaper(paper: Paper): Promise<SavedPaper | null> {
  const ids = [canonicalPaperId(paper), paper.id];
  const { data, error } = await database()
    .from("saved_papers")
    .select("*")
    .in("paper_id", ids)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}
export async function savePaper(
  paper: Paper,
  existing?: SavedPaper | null,
  changes?: Partial<Pick<SavedPaper, "note" | "tags" | "status">>,
): Promise<SavedPaper> {
  const current = existing ?? (await savedPaper(paper));
  const { data, error } = await database().rpc("save_library_item", {
    paper: { ...paper, id: current?.paper_id ?? canonicalPaperId(paper) },
    expected_revision: current?.revision ?? 0,
    reading_status: changes?.status ?? current?.status ?? "to_read",
    tags: changes?.tags ?? current?.tags ?? [],
    note: changes?.note ?? current?.note ?? "",
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw Error("Server did not confirm the save.");
  return row;
}
export function download(name: string, data: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
