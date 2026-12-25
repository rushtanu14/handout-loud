import { MotionConfig } from "motion/react";
import { Component, lazy, type ReactNode, StrictMode, Suspense, useDeferredValue, useLayoutEffect, useRef, ViewTransition } from "react";
import { createRoot } from "react-dom/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { useDesk } from "@/lib/desk";
import { byKeyboard } from "@/lib/motion";
import { useRoute } from "@/lib/route";
import { About } from "@/pages/about";
import { Landing } from "@/pages/landing";
import { NotFound } from "@/pages/not-found";
import "./index.css";

const Workspace = lazy(() => import("@/pages/workspace").then((page) => ({ default: page.Workspace })));

function App() {
  const route = useDeferredValue(useRoute()); // the old page stays up until the new one is ready
  const shown = useRef(route);
  const { open, reading } = useDesk();
  useLayoutEffect(() => {
    // A phone's browser colors its own bar like this, and the start page is dark at noon too.
    for (const bar of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")) bar.content = getComputedStyle(document.body).backgroundColor;
    if (shown.current === route) return;
    shown.current = route;
    scrollTo(0, 0);
    const title = document.querySelector("h1")!;
    title.tabIndex = -1;
    title.focus({ preventScroll: true }); // so a screen reader reads out the new page
  }, [route]);
  // A worksheet that was just read turns the light on, and lamp.css has the movement. React holds a page's effects back until it is over, so no other way in may wait for it.
  const lightOn = shown.current === "/" && route === "/worksheet" && !!open && open.name === reading && !byKeyboard();
  return (
    <ViewTransition default="none" update={lightOn ? "light-on" : "none"}>
      {route === "/" ? <Landing /> : route === "/worksheet" ? <Workspace /> : route === "/about" ? <About /> : <NotFound />}
    </ViewTransition>
  );
}

/** Shown when a part of the page fails, or cannot be fetched on a bad connection. */
class Broken extends Component<{ children: ReactNode }> {
  state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="page py-16">
        <h1 className="text-4xl font-bold">Something on this page stopped working</h1>
        <p className="mt-4 mb-8 max-w-[60ch] text-lg">Check your connection, then load the page again. A worksheet you had open is kept in this browser, with your fixes. If that does not help, open the file again from the start page.</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => location.reload()}>
            Load the page again
          </Button>
          <a href="/" className={buttonVariants()}>
            Go to the start page
          </a>
        </div>
      </main>
    );
  }
}

// A file dropped outside the drop zone would otherwise replace the page.
for (const type of ["dragover", "drop"]) addEventListener(type, (event) => event.preventDefault());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <Broken>
        <Suspense>
          <App />
        </Suspense>
      </Broken>
    </MotionConfig>
  </StrictMode>,
);
