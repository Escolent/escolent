import { describe, expect, it } from "vitest";
import {
  buildQueueKey,
  clearQueuedSubmission,
  loadQueuedSubmission,
  queuedSubmissionToFormData,
  saveQueuedSubmission,
  type OfflineQueueStorage,
  type QueuedRegisterSubmission,
} from "./offline-queue";

function fakeStorage(): OfflineQueueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const SAMPLE: QueuedRegisterSubmission = {
  classId: "class-1",
  dateIso: "2026-08-10",
  marks: [
    { studentId: "s1", status: "present", note: "" },
    { studentId: "s2", status: "excused", note: "Dentist" },
  ],
  queuedAtIso: "2026-08-10T08:05:00.000Z",
};

describe("buildQueueKey", () => {
  it("is namespaced and deterministic per class+date", () => {
    expect(buildQueueKey("class-1", "2026-08-10")).toBe("escolent:attendance:offline-queue:class-1:2026-08-10");
    expect(buildQueueKey("class-1", "2026-08-10")).toBe(buildQueueKey("class-1", "2026-08-10"));
    expect(buildQueueKey("class-1", "2026-08-11")).not.toBe(buildQueueKey("class-1", "2026-08-10"));
  });
});

describe("saveQueuedSubmission / loadQueuedSubmission — round trip", () => {
  it("saves and reads back an identical submission", () => {
    const storage = fakeStorage();
    expect(saveQueuedSubmission(storage, SAMPLE)).toBe(true);
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toEqual(SAMPLE);
  });

  it("returns null for a class+date with nothing queued", () => {
    const storage = fakeStorage();
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toBeNull();
  });

  it("a second save for the same class+date overwrites the first", () => {
    const storage = fakeStorage();
    saveQueuedSubmission(storage, SAMPLE);
    const second: QueuedRegisterSubmission = { ...SAMPLE, marks: [{ studentId: "s1", status: "late", note: "" }] };
    saveQueuedSubmission(storage, second);
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toEqual(second);
  });

  it("does not clobber a different class or date's queued submission", () => {
    const storage = fakeStorage();
    saveQueuedSubmission(storage, SAMPLE);
    saveQueuedSubmission(storage, { ...SAMPLE, classId: "class-2" });
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toEqual(SAMPLE);
    expect(loadQueuedSubmission(storage, "class-2", "2026-08-10")?.classId).toBe("class-2");
  });

  it("returns false from saveQueuedSubmission when the underlying storage throws", () => {
    const storage: OfflineQueueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota exceeded");
      },
      removeItem: () => {},
    };
    expect(saveQueuedSubmission(storage, SAMPLE)).toBe(false);
  });

  it("treats a corrupted (non-JSON) stored value as nothing queued, not a crash", () => {
    const storage = fakeStorage();
    storage.data.set(buildQueueKey("class-1", "2026-08-10"), "{not json");
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toBeNull();
  });

  it("treats a stored value with the wrong shape as nothing queued", () => {
    const storage = fakeStorage();
    storage.data.set(buildQueueKey("class-1", "2026-08-10"), JSON.stringify({ hello: "world" }));
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toBeNull();
  });

  it("treats a malformed mark inside an otherwise-valid envelope as nothing queued", () => {
    const storage = fakeStorage();
    storage.data.set(
      buildQueueKey("class-1", "2026-08-10"),
      JSON.stringify({ ...SAMPLE, marks: [{ studentId: "s1" }] }),
    );
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toBeNull();
  });
});

describe("clearQueuedSubmission", () => {
  it("removes exactly the one class+date entry", () => {
    const storage = fakeStorage();
    saveQueuedSubmission(storage, SAMPLE);
    saveQueuedSubmission(storage, { ...SAMPLE, classId: "class-2" });
    clearQueuedSubmission(storage, "class-1", "2026-08-10");
    expect(loadQueuedSubmission(storage, "class-1", "2026-08-10")).toBeNull();
    expect(loadQueuedSubmission(storage, "class-2", "2026-08-10")).not.toBeNull();
  });

  it("does not throw when clearing a key that was never set", () => {
    const storage = fakeStorage();
    expect(() => clearQueuedSubmission(storage, "class-1", "2026-08-10")).not.toThrow();
  });
});

describe("queuedSubmissionToFormData", () => {
  it("rebuilds the exact FormData shape submitAttendanceRegister expects", () => {
    const formData = queuedSubmissionToFormData(SAMPLE);
    expect(formData.get("class_id")).toBe("class-1");
    expect(formData.get("date")).toBe("2026-08-10");
    expect(formData.get("student_ids")).toBe("s1,s2");
    expect(formData.get("status_s1")).toBe("present");
    expect(formData.get("note_s1")).toBe("");
    expect(formData.get("status_s2")).toBe("excused");
    expect(formData.get("note_s2")).toBe("Dentist");
  });

  it("produces empty student_ids for a submission with no marks", () => {
    const formData = queuedSubmissionToFormData({ ...SAMPLE, marks: [] });
    expect(formData.get("student_ids")).toBe("");
  });
});
