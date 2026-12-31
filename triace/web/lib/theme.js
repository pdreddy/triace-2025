// Day (white) is the default. A visitor's own choice is kept on their device.
// server/page.js applies it before the first paint, so pages never flash.
import { createStore } from "./store.js";

const root = document.documentElement;
const theme = createStore(root.dataset.theme === "dark" ? "dark" : "light");
export const useTheme = theme.use;
function show(next) {
  root.dataset.theme = next;
  // The phone's status bar matches the header.
  document.querySelector("[name=theme-color]").content = next === "dark" ? "#0b1f36" : "#173f7a";
  theme.set(next);
}
export function setTheme(next) {
  show(next);
  try {
    localStorage.setItem("triace-theme", next);
  } catch {} // Private browsing can block storage.
}
// Another open tab changed it.
addEventListener("storage", (e) => {
  if (e.key === "triace-theme" && e.newValue) show(e.newValue);
});
