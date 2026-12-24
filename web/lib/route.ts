import { useSyncExternalStore } from "react";

const watch = (changed: () => void) => {
  addEventListener("popstate", changed);
  return () => removeEventListener("popstate", changed);
};

export const useRoute = () => useSyncExternalStore(watch, () => location.pathname);

/** `id` is the worksheet to show there. */
export function go(path: "/" | "/worksheet", id?: string) {
  history.pushState({ id }, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}
