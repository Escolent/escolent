import { describe, expect, it } from "vitest";
import {
  hasUnderstandingEngineAccess,
  isSchoolTier,
  requireUnderstandingEngineAccess,
  resolveSchoolTier,
  SCHOOL_TIERS,
  type TierQueryClient,
} from "./tier";

describe("isSchoolTier", () => {
  it("accepts every real tier value", () => {
    for (const tier of SCHOOL_TIERS) {
      expect(isSchoolTier(tier)).toBe(true);
    }
  });

  it("rejects an unrecognised value", () => {
    expect(isSchoolTier("premium")).toBe(false);
    expect(isSchoolTier("")).toBe(false);
    expect(isSchoolTier("payments")).toBe(false);
  });
});

describe("hasUnderstandingEngineAccess", () => {
  it("denies Free", () => {
    expect(hasUnderstandingEngineAccess("free")).toBe(false);
  });

  it("allows Add-on, Full School-OS, and Enterprise", () => {
    expect(hasUnderstandingEngineAccess("add_on")).toBe(true);
    expect(hasUnderstandingEngineAccess("full_school_os")).toBe(true);
    expect(hasUnderstandingEngineAccess("enterprise")).toBe(true);
  });
});

// Cast through `unknown` — see tier.ts's own comment on why TierQueryClient
// is the real (untyped) SupabaseClient rather than a narrow structural
// interface: that shape hit a real TS2589 comparing against the SDK's
// generic query-builder chain. This fake only ever needs to satisfy
// resolveSchoolTier's actual runtime call shape
// (.from().select().eq().maybeSingle()), not the full SDK surface.
function fakeClient(row: { tier: string } | null, errorMessage?: string): TierQueryClient {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: row,
            error: errorMessage ? { message: errorMessage } : null,
          }),
        }),
      }),
    }),
  } as unknown as TierQueryClient;
}

describe("resolveSchoolTier", () => {
  it("returns the school's real tier", async () => {
    await expect(resolveSchoolTier(fakeClient({ tier: "add_on" }), "school-1")).resolves.toBe("add_on");
  });

  it("fails closed to 'free' when the school row is missing", async () => {
    await expect(resolveSchoolTier(fakeClient(null), "school-1")).resolves.toBe("free");
  });

  it("fails closed to 'free' when the query errors", async () => {
    await expect(resolveSchoolTier(fakeClient(null, "connection reset"), "school-1")).resolves.toBe("free");
  });

  it("fails closed to 'free' for an unrecognised stored value", async () => {
    await expect(resolveSchoolTier(fakeClient({ tier: "legacy_premium" }), "school-1")).resolves.toBe("free");
  });

  it("fails closed to 'free' when the client itself throws", async () => {
    const throwingClient = {
      from: () => {
        throw new Error("network down");
      },
    } as unknown as TierQueryClient;
    await expect(resolveSchoolTier(throwingClient, "school-1")).resolves.toBe("free");
  });
});

describe("requireUnderstandingEngineAccess", () => {
  it("denies a Free-tier school", async () => {
    const result = await requireUnderstandingEngineAccess(fakeClient({ tier: "free" }), "school-1");
    expect(result).toEqual({ tier: "free", allowed: false });
  });

  it("allows a Full School-OS school", async () => {
    const result = await requireUnderstandingEngineAccess(fakeClient({ tier: "full_school_os" }), "school-1");
    expect(result).toEqual({ tier: "full_school_os", allowed: true });
  });

  it("denies (fails closed) when the tier can't be resolved at all", async () => {
    const result = await requireUnderstandingEngineAccess(fakeClient(null, "timeout"), "school-1");
    expect(result).toEqual({ tier: "free", allowed: false });
  });
});
