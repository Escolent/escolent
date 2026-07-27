// A plain, non-"use server" module — Next.js requires a "use server" file
// (actions.ts) to export ONLY async functions; a plain object export like
// `initialSaveMarksState` breaks that rule at build time ("A 'use server'
// file can only export async functions, found object"). Splitting this small
// bit of shared state/type out is the fix, not a stylistic choice.
export interface SaveMarksState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: Record<string, string>;
}

export const initialSaveMarksState: SaveMarksState = { status: "idle", message: null, fieldErrors: {} };
