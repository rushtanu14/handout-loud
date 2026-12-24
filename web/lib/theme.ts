import { useSyncExternalStore } from "react";

const root = document.documentElement;

function subscribe(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(root, { attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** The first choice comes from the device, in public/theme.js. */
export function useTheme() {
  const dark = useSyncExternalStore(subscribe, () => root.classList.contains("dark"));
  const toggle = () => {
    root.classList.toggle("dark", !dark);
    try {
      localStorage.setItem("theme", dark ? "light" : "dark");
    } catch {
      // Storage can be switched off. The theme still changes for this visit.
    }
  };
  return { dark, toggle };
}
