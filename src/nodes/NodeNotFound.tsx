import { Link } from "react-router";

import { buttonClass } from "../components/StatusMessage";

/** The alert for a node the API doesn't know, with a way back to the landscape. */
export function NodeNotFound({ env, id }: { env: string; id: string }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <p>
        Node {env}/{id} not found
      </p>
      <Link to="/" className={buttonClass}>
        Go to the landscape
      </Link>
    </div>
  );
}
