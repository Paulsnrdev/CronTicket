import { NotFoundMessage } from "@/components/shared/not-found-message";

// notFound() from a public page renders inside the public layout, which already has the header
// and footer; the root not-found page brings its own.
export default function PublicNotFound() {
  return <NotFoundMessage />;
}
