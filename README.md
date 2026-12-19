# arch-web

The Architecture E2E web app: a React 19 SPA (Vite, TypeScript, Tailwind 4, React Router 7,
TanStack Query) that will show the landscape, app-focus and impact views, editors and admin.

This first slice is the walking skeleton: runtime config, Keycloak sign-in (Authorization Code +
PKCE, tokens in memory only, silent refresh), an app shell whose user menu comes from
`GET /api/v1/me`, and RP-initiated sign-out. The impact slice adds the first view, the impact
analysis at `/impact/:env/:id`. The change request slice adds `/changes`, `/changes/new` and
`/changes/:id`.

## Prerequisites

- Node 26 (`.nvmrc`; `nvm use` or `fnm use`) and pnpm 10 (`packageManager` in `package.json`).
- The hub's local dev stack (Keycloak with realm `arch`) and a running `arch-api`: see the hub's
  `AGENTS.md`, *Local services*.

## Run it

From the hub:

```bash
dev/bin/stack up                # Postgres and Keycloak
dev/bin/apply-env arch-web      # writes repos/arch-web/.env with dummy values
```

Start `arch-api` (see its README), then in this repo:

```bash
pnpm install
pnpm dev                        # http://localhost:5173
```

The realm's `arch-web` client accepts redirects to `http://localhost:5173/*` only, so sign-in
works on that port. Tokens are kept in memory, so a reload signs in again (Keycloak returns at
once while its session lives).

## Session

A `401` from the API signs in again at most once per 60 s. The time of the last automatic sign-in
is kept in `sessionStorage` under `arch.reauth.at` (epoch milliseconds only, never a token or a
claim). A second `401` within 60 s shows "Your session was rejected by the API. Try signing in
again." with "Sign in again" and "Sign out" instead of redirecting again, so a token the API keeps
rejecting cannot loop. A failed silent refresh still signs in again at once.

A `503 /problems/auth-unavailable` (the API has not loaded Keycloak's signing keys yet) shows
"Sign-in is unavailable, try again"; "Try again" asks the API again.

## Views

Every view renders inside the shell (header with a "Change requests" link to `/changes`, and the
user menu); any other path shows "The landscape is coming soon.".

- **`/impact/:env/:id`**: what a change to node `id` in environment `env` affects, from
  `GET /api/v1/impact/{environment}/{id}` (`specs/007_impact-analysis.md`). A React Flow canvas
  (region "Impact graph", laid out by ELK.js in a web worker) shows the node highlighted, upstream
  nodes (the ones that reach it) left in amber and downstream nodes (the ones it reaches) right in
  sky blue, each with its distance; nothing else of the landscape is drawn. The canvas is always
  light, on an off-white (stone-50) surface whatever the system colour scheme, with 2px slate edges
  and arrowheads. Beside it, the same
  result as lists, the accessible alternative to the canvas: "Upstream (impacted)" first, then
  "Downstream (dependencies)", each grouped by owner team as `<team> (<count>)`, with every node's
  name, id, distance and path (`Web shop → calls → Orders API`).
  - Show impact (`specs/007_impact-analysis.md`, SPEC-impact-analysis-09): right-clicking a canvas
    node opens a menu, instead of the browser's, with **Show impact**, which opens that node's
    impact in the same environment (`/impact/<env>/<node id>`, a new history entry, so Back returns
    to the previous node). It is disabled on the selected node, and the depth and edge-type filters
    are kept. Arrow keys move through the menu, Enter chooses, and Escape, a click outside, a pan,
    a zoom or a scroll close it. In the lists, each node's name is a link to the same view. A
    left-click on a node does nothing.
  - Criticality and lifecycle (`specs/002_model.md`, SPEC-model-11): every node, in the canvas
    (the selected node included) and in the lists, shows a criticality badge, `Critical`, `High`,
    `Medium`, `Low` or `Not set` when the node has none, read by screen readers as
    `Criticality: <label>`. A retired node is drawn dimmed with a `Retired` label: in the canvas on a
    muted surface (white instead of its side fill, the selected node slate-500 instead of
    slate-900) with a dashed border in its side colour, in the lists with a dashed border, a grey
    left bar and a grey background. Its text keeps full contrast (no opacity); it keeps its side colour, distance, path and edges, stays in its team and is
    counted in the team heading. Other lifecycle values show no label. Canvas nodes are announced as
    `<name>, <side>, distance <n>, criticality <label>` plus `, retired` when retired. Meaning is
    always in the text; colour, the muted surface and the dashed border only repeat it.
  - Controls: "Environment" (re-runs the analysis for the same id in the chosen environment),
    "Maximum depth" (Unlimited or 1–10) and one "Edge types" checkbox per edge type but `owned_by`,
    all checked by default; the last checked one can't be unchecked. Depth and edge types are kept
    when the environment changes. With every type checked no `edge_types` is sent; otherwise one
    comma-joined `edge_types` parameter.
  - CR reference, Export Markdown and Print (`specs/007_impact-analysis.md`,
    SPEC-impact-analysis-06): the optional "CR reference" field with the controls lives only in the
    URL as `cr=` (typing replaces the history entry; empty removes it). It is kept when the
    environment changes, on **Show impact** and on the list links, and is never stored nor sent to
    the API. Once an analysis has loaded, **Export Markdown** downloads
    `impact-<env>-<id>-<yyyy-mm-dd>.md`, built in the browser: a title, the metadata (CR reference,
    date and time with the browser's time zone, analyst from `/me`, environment, node, maximum depth,
    edge types), then "Upstream (impacted)" and "Downstream (dependencies)" by team, every node with
    its distance, criticality, `retired` when retired, and path. Values are Markdown-escaped on one
    line. **Print** opens the browser's print dialog ("Save as PDF" gives the PDF): the app header,
    the controls, the buttons and the canvas are hidden, a report header repeats the metadata, and
    the lists take the full width.
  - States: "Loading impact…" while it loads; "Couldn't load the impact analysis" with "Try again"
    on an error; "Node not found" with "Back to home" on a `404` when the page opens; "<id> doesn't
    exist in <env>" with the controls still there on a `404` after changing the environment;
    "Nothing depends on <name> in <env>" when upstream is empty. An empty downstream shows only its
    heading.

- **`/changes`, `/changes/new`, `/changes/:id`**: change requests (`specs/010_change-management.md`),
  from `/api/v1/change-requests`.
  - `/changes` lists them as a table, newest planned start first: CR (`CR-<n>`, linking to its
    page), Title, Status, Environment, Planned start, Requester. Filters "Status", "Environment"
    and "Team" (each "All" plus the values) are sent as `status`, `environment` and `team`.
    "Load more" fetches the next page while the API returns a `next_cursor`. "New change request"
    shows for editors and admins. States: "Loading change requests…"; "Couldn't load change
    requests" with "Try again"; "No change requests yet".
  - `/changes/new` and editing a draft use one form: Title, Description, Environment, Targets,
    Planned start and Planned end (`datetime-local` in the browser's time zone, sent as UTC),
    Implementation plan, Rollback plan and External reference (optional). Targets is a search of
    the chosen environment's nodes (`GET /api/v1/nodes?environment=&q=&limit=20`), disabled until
    an environment is chosen; changing the environment clears the targets, and each chosen target
    shows with a "Remove" button. On a `422` every field named in `errors[]` (`body.<field>`, or
    `body.targets[<i>]` prefixed with the target id) shows its message under the field, with
    `aria-invalid` and `aria-describedby`, and an alert says "Fix the highlighted fields"; a
    secret shows "looks like a secret". Saving a new CR opens its page. Without the editor or admin
    role the page says "You need the editor role to create a change request".
  - `/changes/:id` shows `CR-<n>: <title>`, status, environment, requester, planned start and end,
    external reference, targets (each linking to `/impact/<env>/<id>`, marked "(deleted)" when the
    node no longer exists), description and both plans. A submitted CR shows its frozen impact:
    when it was taken, the upstream count per criticality (Critical, High, Medium, Low, Not set),
    "Highest criticality impacted" with its badge, then "Upstream (impacted)" and "Downstream
    (dependencies)" grouped by owner team as `<team> (<count>)` with each node's name, id,
    distance, criticality badge and retired styling, as in the impact view. A draft says "The
    impact is taken when the change request is submitted." When the model changed since, a status
    banner says "The model has changed since this CR was submitted. Withdraw and resubmit to
    refresh the impact."
  - Actions show only to admins, and to editors who are the requester or in the current owner team
    of a target: Edit (in place) and Submit on a draft, Withdraw on a submitted or rejected CR, and
    "Cancel change request" on a draft, submitted or approved CR, which first asks in the page
    "Cancel this change request? This can't be undone." ("Cancel change request" or "Keep it").
    Writes send `If-Match` with the CR's `ETag`. A `412` says "Someone else changed this change
    request." and a `409` "This action isn't possible in the change request's current status",
    each with "Reload", which reads the CR again (and refills the form with it). States: "Loading
    change request…"; "Couldn't load change requests" with "Try again"; "Change request not found"
    with "Back to change requests" on a `404`.

## Configuration

At start-up the app fetches `GET /config.json` from its own origin:

```json
{ "apiBaseUrl": "http://localhost:8080", "oidcAuthority": "http://localhost:8180/realms/arch", "oidcClientId": "arch-web" }
```

Any key it can't get (no file, an error, HTML, or the key missing) falls back to the build-time
variable: `VITE_API_BASE_URL`, `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID` (see `.env.example`).
In dev, Vite answers `/config.json` with `index.html`, so the `VITE_*` values apply. When neither
source has a key, the page says which ones are missing. `apiBaseUrl` is an origin without a path.

## API types

`src/api/schema.d.ts` is generated from `arch-api`'s `api/openapi.yaml`; never edit it by hand.

```bash
pnpm gen:api                    # reads ../arch-api/api/openapi.yaml
ARCH_API_OPENAPI=/path/to/openapi.yaml pnpm gen:api
```

The default path is the sibling repo, both in the hub's `repos/` and in a factory worktree.

## Checks

The same steps run in CI (`.github/workflows/ci.yml`) and in the hub's factory gate
(`factory/checks/arch-web.sh`):

```bash
pnpm install --frozen-lockfile
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

## Documents

In the hub's `docs/`: specs `specs/001_identity-access.md`, `specs/007_impact-analysis.md`,
`specs/009_operations.md` and `specs/010_change-management.md`; ADRs
`adr/0007` (frontend stack), `adr/0008` (Keycloak), `adr/0010` (CI), `adr/0011`
(observability, `traceparent`) and `adr/0013` (runtime versions).
