import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveOneStudent, resolveStudentsForBatch } from "./guardian-resolution";

/** A minimal, chainable, thenable stand-in for the one query shape this file
 * issues (`.from().select().eq().eq().in().returns()`), so this stays a fast
 * DB-free unit test, same discipline as every other file in lib/import.
 * Every builder method returns the SAME object (chainable in any order/
 * count), and `.then` is what actually resolves it — matching how
 * supabase-js's real PostgrestFilterBuilder is itself a thenable. */
function fakeSupabase(response: { data: unknown; error: unknown }): SupabaseClient {
  const builder = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    returns: () => builder,
    then: (resolve: (value: typeof response) => void, reject: (reason: unknown) => void) =>
      Promise.resolve(response).then(resolve, reject),
  };
  return { from: () => builder } as unknown as SupabaseClient;
}

describe("resolveStudentsForBatch", () => {
  it("returns an empty map for an empty/blank input list", async () => {
    const supabase = fakeSupabase({ data: [], error: null });
    const result = await resolveStudentsForBatch(supabase, "school-1", ["", "   "]);
    expect(result.size).toBe(0);
  });

  it("resolves an external_id with exactly one match", async () => {
    const supabase = fakeSupabase({
      data: [{ external_id: "BP000123", entity_id: "student-1" }],
      error: null,
    });
    const result = await resolveStudentsForBatch(supabase, "school-1", ["BP000123"]);
    expect(result.get("BP000123")).toEqual({ status: "resolved", studentId: "student-1" });
  });

  it("resolves to not_found when nothing matches", async () => {
    const supabase = fakeSupabase({ data: [], error: null });
    const result = await resolveStudentsForBatch(supabase, "school-1", ["NOPE999"]);
    expect(result.get("NOPE999")).toEqual({ status: "not_found" });
  });

  it("resolves to ambiguous when more than one row matches the same external_id", async () => {
    const supabase = fakeSupabase({
      data: [
        { external_id: "DUP001", entity_id: "student-1" },
        { external_id: "DUP001", entity_id: "student-2" },
      ],
      error: null,
    });
    const result = await resolveStudentsForBatch(supabase, "school-1", ["DUP001"]);
    expect(result.get("DUP001")).toEqual({ status: "ambiguous" });
  });

  it("resolves every requested id to not_found on a query error, never throwing", async () => {
    const supabase = fakeSupabase({ data: null, error: { message: "connection reset" } });
    const result = await resolveStudentsForBatch(supabase, "school-1", ["BP000123", "BP000456"]);
    expect(result.get("BP000123")).toEqual({ status: "not_found" });
    expect(result.get("BP000456")).toEqual({ status: "not_found" });
  });

  it("de-duplicates repeated ids in the input before querying", async () => {
    const supabase = fakeSupabase({
      data: [{ external_id: "BP000123", entity_id: "student-1" }],
      error: null,
    });
    const result = await resolveStudentsForBatch(supabase, "school-1", ["BP000123", "BP000123", " BP000123 "]);
    expect(result.size).toBe(1);
    expect(result.get("BP000123")).toEqual({ status: "resolved", studentId: "student-1" });
  });
});

describe("resolveOneStudent", () => {
  it("resolves a single id via the same bulk path", async () => {
    const supabase = fakeSupabase({
      data: [{ external_id: "BP000123", entity_id: "student-1" }],
      error: null,
    });
    const result = await resolveOneStudent(supabase, "school-1", "BP000123");
    expect(result).toEqual({ status: "resolved", studentId: "student-1" });
  });

  it("returns not_found for a blank id without querying anything meaningful", async () => {
    const supabase = fakeSupabase({ data: [], error: null });
    const result = await resolveOneStudent(supabase, "school-1", "   ");
    expect(result).toEqual({ status: "not_found" });
  });
});
