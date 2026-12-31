// Makes the site installable as an app and keeps it opening while offline.
import { createStore } from "./store.js";

const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
// iPadOS calls itself a Mac, but only the iPad has a touch screen.
const apple =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// "" nothing to offer, "ready" one tap installs, "apple" needs the Share menu.
const offer = createStore(!installed && apple ? "apple" : "");
export const useInstall = offer.use;

let prompt;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  prompt = e;
  offer.set("ready");
});
addEventListener("appinstalled", () => offer.set(""));
export async function install() {
  await prompt?.prompt();
  prompt = null; // A browser allows each prompt once.
  offer.set("");
}
export function startApp() {
  navigator.serviceWorker?.register("/sw.js").catch(() => {});
}
