import { Link } from "react-router";

import { buttonClass } from "./StatusMessage";

/** Any path the app has no view for. */
export function NotFound() {
  return (
    <div className="flex flex-col items-start gap-3">
      <p>Page not found</p>
      <Link to="/" className={buttonClass}>
        Go to the landscape
      </Link>
    </div>
  );
}
