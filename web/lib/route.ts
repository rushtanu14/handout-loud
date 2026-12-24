import { useSyncExternalStore } from "react";

const watch = (changed: () => void) => {
  addEventListener("popstate", changed);
  return () => removeEventListener("popstate", changed);
};

export const useRoute = () => useSyncExternalStore(watch, () => location.pathname);

export type Path = "/" | "/worksheet" | "/about";

/** `id` is the worksheet to show there. */
export function go(path: Path, id?: string) {
  history.pushState({ id }, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
}
