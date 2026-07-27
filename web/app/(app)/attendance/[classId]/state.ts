// A plain module, not "use server" (see gradebook's own assessment/state.ts
// for why this split exists — a "use server" file may only export async
// functions).
export interface SubmitRegisterState {
  status: "idle" | "success" | "error";
  message: string | null;
}

export const initialSubmitRegisterState: SubmitRegisterState = { status: "idle", message: null };
