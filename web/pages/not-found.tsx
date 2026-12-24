import { PageLink, SiteHeader } from "@/components/site";
import { buttonVariants } from "@/components/ui/button";

export function NotFound() {
  return (
    <>
      <title>Page not found, Handout Loud</title>
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-8 sm:py-24">
        <h1 className="text-4xl font-bold">There is nothing at this address</h1>
        <p className="mt-4 mb-8 text-lg">The link may be old, or a letter may be missing.</p>
        <PageLink to="/" className={buttonVariants({ variant: "primary" })}>
          Go to the start
        </PageLink>
      </main>
    </>
  );
}
