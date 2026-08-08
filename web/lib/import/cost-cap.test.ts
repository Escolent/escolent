import { describe, expect, it } from "vitest";
import {
  checkMigrationCostCap,
  getImportBatchAiSpend,
  MIGRATION_AI_COST_CAP_USD,
  type CostCapQueryClient,
} from "./cost-cap";

describe("checkMigrationCostCap — pure decision logic", () => {
  it("allows a call that stays well under the $10 cap", () => {
    const result = checkMigrationCostCap(2.5, 1.0);
    expect(result.totalIfProceedingUsd).toBeCloseTo(3.5);
    expect(result.wouldExceedCap).toBe(false);
    expect(result.requiresConfirmation).toBe(false);
  });

  it("requires confirmation the instant the projected total meets the cap exactly", () => {
    const result = checkMigrationCostCap(8, 2);
    expect(result.totalIfProceedingUsd).toBe(10);
    expect(result.wouldExceedCap).toBe(true);
    expect(result.requiresConfirmation).toBe(true);
  });

  it("requires confirmation once the projected total exceeds the cap", () => {
    const result = checkMigrationCostCap(9.5, 1.5);
    expect(result.wouldExceedCap).toBe(true);
    expect(result.requiresConfirmation).toBe(true);
  });

  it("does not require confirmation for a batch with zero spend so far and a small next call", () => {
    const result = checkMigrationCostCap(0, 0.03);
    expect(result.wouldExceedCap).toBe(false);
  });

  it("respects a caller-supplied cap instead of the default $10", () => {
    const result = checkMigrationCostCap(4, 2, 5);
    expect(result.wouldExceedCap).toBe(true);
  });

  it("exports the R1-24 cap as a named constant equal to $10", () => {
    expect(MIGRATION_AI_COST_CAP_USD).toBe(10);
  });
});

describe("getImportBatchAiSpend — DB read", () => {
  // Cast through `unknown` — see cost-cap.ts's own comment on why
  // CostCapQueryClient is the real (untyped) SupabaseClient rather than a
  // narrow structural interface: that shape hit a real TS2589 comparing
  // against the SDK's generic query-builder chain. This fake only ever
  // needs to satisfy getImportBatchAiSpend's actual runtime call shape
  // (.from().select().eq().eq().returns()), not the full SDK surface.
  function fakeClient(rows: { cost_usd: number | null }[] | null, errorMessage?: string): CostCapQueryClient {
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              returns: async () => ({
                data: rows,
                error: errorMessage ? { message: errorMessage } : null,
              }),
            }),
          }),
        }),
      }),
    } as unknown as CostCapQueryClient;
  }

  it("sums cost_usd across all matching rows", async () => {
    const client = fakeClient([{ cost_usd: 1.2 }, { cost_usd: 0.8 }, { cost_usd: 3.0 }]);
    await expect(getImportBatchAiSpend(client, "school-1")).resolves.toBeCloseTo(5.0);
  });

  it("treats a null cost_usd (e.g. an errored generation) as zero, not NaN", async () => {
    const client = fakeClient([{ cost_usd: 1.0 }, { cost_usd: null }]);
    await expect(getImportBatchAiSpend(client, "school-1")).resolves.toBe(1.0);
  });

  it("returns 0 for a school with no import.column_mapping generations yet", async () => {
    const client = fakeClient([]);
    await expect(getImportBatchAiSpend(client, "school-1")).resolves.toBe(0);
  });

  it("returns 0 when the query returns null data", async () => {
    const client = fakeClient(null);
    await expect(getImportBatchAiSpend(client, "school-1")).resolves.toBe(0);
  });

  it("throws a human-readable error when the query itself fails", async () => {
    const client = fakeClient(null, "connection reset");
    await expect(getImportBatchAiSpend(client, "school-1")).rejects.toThrow(/connection reset/);
  });
});
