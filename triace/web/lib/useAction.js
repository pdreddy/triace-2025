// Runs a save and tracks its busy and message state.
import { useState } from "react";

export function useAction() {
  const [state, set] = useState({ busy: false, error: "", done: "" });
  async function run(action, done = "") {
    set({ busy: true, error: "", done: "" });
    try {
      const result = await action();
      set({
        busy: false,
        error: "",
        done: typeof done === "function" ? done(result) : done,
      });
      return true;
    } catch (e) {
      set({ busy: false, error: e.message, done: "" });
      return false;
    }
  }
  return { ...state, run, clear: () => set({ busy: false, error: "", done: "" }) };
}
