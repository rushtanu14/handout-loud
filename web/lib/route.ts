import { useSyncExternalStore } from "react";

const watch = (changed: () => void) => {
  addEventListener("popstate", changed);
  return () => removeEventListener("popstate", changed);
};

export const useRoute = () => useSyncExternalStore(watch, () => location.pathname);

export function go(path: "/" | "/worksheet") {
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}
