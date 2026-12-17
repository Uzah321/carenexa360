import { Button, EmptyState } from "../design-system";

/** Shown if a page fails to draw, in place of the router's own screen, which prints a stack trace. */
export function PageCrash() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper p-6">
      <EmptyState
        message="Something went wrong showing this page."
        action={<Button onClick={() => window.location.reload()}>Reload the page</Button>}
      />
    </div>
  );
}
