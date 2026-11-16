"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  canonicalPaperId,
  type SavedPaper,
} from "../../../packages/shared-types/src/web";
import type { Paper } from "../../../packages/shared-types/src/index";
export const configured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
let client: SupabaseClient | undefined;
export function database() {
  if (!configured)
    throw Error(
      "Authentication is not configured. Set the public Supabase URL and anon key.",
    );
  return (client ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        flowType: "pkce",
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    },
  ));
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const { data } = await database().auth.getSession();
  if (!data.session) throw Error("Sign in to continue.");
  const response = await fetch("/api" + path, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
      ...options.headers,
    },
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error ?? "Request failed");
  return result;
}
export async function allRows<T>(
  table: string,
  filter?: { column: string; value: string },
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    let query = database().from(table).select("*").order("id");
    if (filter) query = query.eq(filter.column, filter.value);
    const { data, error } = await query.range(from, from + 499);
    if (error) throw error;
    rows.push(...(data as T[]));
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
