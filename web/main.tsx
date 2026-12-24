import { MotionConfig } from "motion/react";
import { Component, lazy, type ReactNode, StrictMode, Suspense, useDeferredValue, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { useRoute } from "@/lib/route";
import { About } from "@/pages/about";
import { Landing } from "@/pages/landing";
import { NotFound } from "@/pages/not-found";
import "./index.css";

const Workspace = lazy(() => import("@/pages/workspace").then((page) => ({ default: page.Workspace })));

function App() {
  const route = useDeferredValue(useRoute()); // the old page stays up until the new one is ready
  const shown = useRef(route);
  useLayoutEffect(() => {
    if (shown.current === route) return;
    shown.current = route;
    scrollTo(0, 0);
    const title = document.querySelector("h1")!;
    title.tabIndex = -1;
    title.focus({ preventScroll: true }); // so a screen reader reads out the new page
  }, [route]);
  if (route === "/") return <Landing />;
  if (route === "/worksheet") return <Workspace />;
  if (route === "/about") return <About />;
  return <NotFound />;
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
