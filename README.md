# arch-web

The Architecture E2E web app: a React 19 SPA (Vite, TypeScript, Tailwind 4, React Router 7,
TanStack Query) that shows the landscape, node (with its focus graph) and impact views, the editors
and the admin area, and will show the other admin pages.

This first slice is the walking skeleton: runtime config, Keycloak sign-in (Authorization Code +
PKCE, tokens in memory only, silent refresh), an app shell whose user menu comes from
`GET /api/v1/me`, and RP-initiated sign-out. The impact slice adds the impact analysis at
`/impact/:env/:id`. The change request slice adds `/changes`, `/changes/new` and `/changes/:id`.
The landscape slice adds the header's Main navigation and the landscape at `/`. The node page
slice adds `/nodes/:env/:id`, a node's details with its edges as a list, and the neighbourhood
slice its Overview tab's focus graph, 1 to 3 hops around the node. The approvals
slice adds the approvals panel and decision forms on `/changes/:id`, and `/approvals`. The add
node slice adds `/nodes/new`, a form to create a node, and the landscape's Add node links. The edit
slice adds `/nodes/:env/:id/edit`, the same form for an existing node, and Edit, Delete and
"Owned by <team>" on the node page and the landscape's side panel. The admin slice adds the Admin
entry, the admin-only `/admin` area and its Teams page at `/admin/teams`, and its Environments page
at `/admin/environments`. The edge slice adds Add edge, Edit and Delete on the node page's Edges
tab. The types slice adds the Types page at `/admin/types`. The network paths slice shows the network
path of each node the node calls, under it on the Overview tab and in the Edges tab's Network path
column. The audit slice adds the Audit page at `/admin/audit`.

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

## Container image

`Dockerfile` builds the SPA (`node:26-alpine`, pnpm from `packageManager`, no `VITE_*` values)
and serves `dist/` from non-root nginx (`nginxinc/nginx-unprivileged`, alpine) on port `8080`.
One image serves every environment: at start the container writes `/config.json` from its
environment (see *Configuration*).

```bash
docker build -t arch-web .
docker run --rm -p 5173:8080 \
  -e API_BASE_URL=http://localhost:8080 \
  -e OIDC_AUTHORITY=http://localhost:8180/realms/arch \
  -e OIDC_CLIENT_ID=arch-web arch-web    # http://localhost:5173
```

Host port 5173, because the realm's `arch-web` client accepts redirects there only.

| env var (all required) | `/config.json` key | example |
|---|---|---|
| `API_BASE_URL` | `apiBaseUrl` | `http://localhost:8080` |
| `OIDC_AUTHORITY` | `oidcAuthority` | `http://localhost:8180/realms/arch` |
| `OIDC_CLIENT_ID` | `oidcClientId` | `arch-web` |

- `docker/entrypoint.d/40-arch-config.sh` runs before nginx starts. A missing or empty variable
  stops the container with `config: <NAME> is required`, a URL without `http://` or `https://`
  with `config: <NAME> is invalid`; values are never printed. It writes `config.json` (JSON
  encoded) and the security headers into `/tmp/arch-web`; with a read-only root filesystem, mount
  a writable volume at `/tmp`.
- It runs as the image's `nginx` user (uid 101).
- `docker/nginx/default.conf`: client routes without a file (`/landscape`, `/nodes/prod/x`) get
  `index.html`; a missing `/assets/...` file is a `404`. Cache headers: `index.html` `no-cache`,
  `/config.json` `no-store`, `/assets/*` (hashed names) `public, max-age=31536000, immutable`.
- Every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy:
  strict-origin-when-cross-origin` and this Content-Security-Policy, where `<api-origin>` and
  `<oidc-origin>` are the scheme, host and port of `API_BASE_URL` and `OIDC_AUTHORITY`:

  ```
  default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:;
  font-src 'self'; connect-src 'self' <api-origin> <oidc-origin>; frame-src 'self' <oidc-origin>;
  worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self' <oidc-origin>;
  frame-ancestors 'self'
  ```

  `worker-src 'self'` lets the landscape start the ELK layout worker, which Vite emits as a
  same-origin file under `/assets/`. `img-src blob:` is for the PNG export, `frame-src` for the
  silent sign-in renewal. There is no `'unsafe-inline'` or `'unsafe-eval'`.

`.github/workflows/image.yml` builds the image on every pull request without pushing, and pushes
to `ghcr.io/clixid/arch-web`:

| event | tag |
|---|---|
| pull request | none (build only) |
| push to `main` | `:<full 40-char git SHA>` |
| push of tag `v1.2.3` | `:1.2.3` |

There is no `latest` tag.

## Session

A `401` from the API signs in again at most once per 60 s. The time of the last automatic sign-in
is kept in `sessionStorage` under `arch.reauth.at` (epoch milliseconds only, never a token or a
claim). A second `401` within 60 s shows "Your session was rejected by the API. Try signing in
again." with "Sign in again" and "Sign out" instead of redirecting again, so a token the API keeps
rejecting cannot loop. A failed silent refresh still signs in again at once.

A `503 /problems/auth-unavailable` (the API has not loaded Keycloak's signing keys yet) shows
"Sign-in is unavailable, try again"; "Try again" asks the API again.

## Views

Every view renders inside the shell: a header with the product name (a link to `/`), the Main
navigation and the user menu. Any other path shows "Page not found" with a "Go to the landscape" link
to `/`.

- **Main navigation**: one list of entries in `src/components/nav.ts` (label, target, the paths
  that make it current, optional `roles`); a later view adds its link by adding an entry. An entry
  with `roles` shows only to users with at least one of them (from `GET /api/v1/me`; while that
  loads or fails, only entries without roles show). This hides links and nothing more: it is not
  access control. The current entry has `aria-current="page"` and is bold and underlined. Today it
  holds Landscape (current on `/` and `/landscape`) and Change requests (current on `/changes` and
  below), both for every user, then Approvals (current on `/approvals`) for editors, admins
  included, and `cab` members, then Admin (to `/admin/teams`, current on `/admin` and below) for
  admins only.
- **`/` and `/landscape?env=&view=&kind=&type=&owner=&tag=&layer=&q=`**: one environment's whole
  graph from `GET /api/v1/graph?environment=` (`specs/005_landscape-view.md`, SPEC-landscape-view-01 and -02)
  on a React Flow canvas (region "Landscape graph", laid out left to right by ELK.js in a web worker,
  the same ELK instance as the impact view). Each node shows its kind's icon, name, type and owner
  (type and team names from `GET /api/v1/types` and `GET /api/v1/teams`, their ids until those
  answer), and is announced as `<name>, <kind> <type>, owner <owner>`. Each seeded edge type has its
  own stroke (solid, dashed, dotted or wider) and an arrowhead; a `calls` edge is labelled
  `<protocol>:<port>`.
  - Node details (SPEC-landscape-view-05): clicking a node, or Tab to it and Enter, opens a side
    panel beside the canvas (a non-modal dialog named by the node) with its Id, Kind, Type, Owner
    and Tags ("None" when it has none), a "Focus" link to `/nodes/<env>/<id>` and an "Impact" link
    to `/impact/<env>/<id>`. Focus moves to its "Close details" button; Close, or Escape inside the
    panel, closes it and gives focus back to the node (or the canvas, when the node is no longer
    rendered). Clicking another node shows that one instead. Double-clicking a node opens
    `/nodes/<env>/<id>`. Until the focus view exists, that path shows "Page not found". After Focus
    and Impact, an admin, or an editor whose teams include the node's owner, gets an "Edit" link
    (named "Edit <name>") to `/nodes/<env>/<id>/edit`; everyone else, and everyone while
    `GET /api/v1/me` loads or fails, sees "Owned by <team>" (the team's name from `GET /api/v1/teams`,
    its id until that answers). The panel has no Delete. The panel
    closes when the environment or the view changes, or a filter or the layer hides its node. Tab reaches only the nodes rendered on screen;
    the list is the complete keyboard alternative. Double-click doesn't zoom the canvas.
  - Graph / List (SPEC-landscape-view-08): the "View" toggle next to the Environment selector sets
    `?view=list` (Graph removes it; both keep `env`, each a new history entry; any other value means
    Graph). The list shows the same graph as two tables in the API's order: Nodes (Name, Id, Kind,
    Type, Owner, Tags; the name opens the same panel, and focus returns to it) and Edges (Type,
    From, To, Attributes, where a `calls` edge shows `<protocol>:<port>`). The states below are the
    same in both views.
  - Search and filters (SPEC-landscape-view-03 and -04), above the canvas or list, over the graph
    already loaded: the "Search nodes" box (a combobox; `/` anywhere on the page focuses it, unless
    typing in a field or holding Ctrl, Meta or Alt) lists up to 10 nodes left by the filters whose id
    or name contains the text, case-insensitively, in the API's order, with their name and id, or
    "No nodes match <query>". Arrow keys and Enter or a click choose one, Escape closes the list.
    The chosen node is centred and ringed on the canvas (announced with `, search result`, zoomed in
    far enough to show its name), or its row in the Nodes table is marked and scrolled into view; the
    details panel doesn't open. Four filters, Kind, Type, Owner team and Tag, list the values present
    in the environment as checkboxes ("None" when there are none); values are OR'ed within a filter
    and AND'ed across filters, and an edge is hidden when either end is. "Clear filters" (disabled
    with none set) removes them all; when nothing matches, the canvas or list says
    "No nodes match these filters". In the URL, `kind`, `type`, `owner` and `tag` repeat once per
    value (`?kind=application&kind=network`, each toggle a new history entry) and `q` is the search
    text (typing replaces the history entry). Changing the environment or the view keeps them, so a
    filtered view survives a reload and can be shared.
  - Layers (SPEC-landscape-view-06): the "Layer" toggle next to "View" (All, Business, Application,
    Infrastructure, Network) shows one layer's nodes: Business is `team` nodes, Application
    `application`, Infrastructure `infrastructure` and Network `network`; `external` nodes belong to
    no layer and show only under All. The filters apply first and the layer second, and search, the
    canvas, the list and the details panel all use what is left. An edge between two shown nodes
    stays; an edge to a node the layer hides is not drawn, and the shown node gets a `+<n>` badge
    (titled `<n> hidden link(s)`, hidden from screen readers) and is announced with
    `, <n> hidden link(s)`, counting incoming and outgoing edges alike. A node a filter hides counts
    for nothing. Under a layer the Nodes table ends with a "Hidden links" column (0 for a node with
    none); under All it is not shown. In the URL, `layer=business|application|infrastructure|network`
    (All removes it, any other value means All, each choice a new history entry); changing the
    environment, the view, the search or "Clear filters" keeps it, and changing it keeps the rest.
    When the filters and the layer leave no nodes, "No nodes match these filters" comes with a
    "Show all layers" button that removes `layer`.
  - Export (SPEC-landscape-view-07): an "Export" button between the "Layer" toggle and the
    Environment selector opens a menu with SVG, PNG, Mermaid and draw.io, in the Graph and List views
    alike. It shows only while the landscape shows nodes: not while loading, on an error, for an
    empty or unknown environment, or with "No nodes match these filters". Every file holds what the
    page shows: the filters, then the layer, and the search result; a node they hide, and its edges,
    is in no file. Files carry only names, types, owners, hidden-link counts, edge types and a
    `calls` edge's protocol:port (Mermaid also each node's id, in a comment), never tags or
    attributes, and always all labels, also beyond 500 nodes.
    - SVG: the ELK layout of the canvas, each node a card with its icon, name, type and owner
      (long text cut with "…"), its `+<n>` badge and, for the search result, a ring; edges styled by
      type with arrowheads; a system font and no external resources. PNG: that SVG drawn on a canvas,
      scaled down to fit 8,192 px per side; if the browser can't, "Couldn't export the PNG" shows
      next to the button and nothing downloads.
    - Mermaid: a `flowchart LR` with nodes `n0`, `n1`, … labelled by name (plus
      ` (<n> hidden link(s))`), edges labelled by type (`calls https:443`), dashed types as `-.->`
      and `runs_on` as `==>`, and the search result in a `highlight` class.
    - draw.io: uncompressed XML with one box per node at its laid-out position (name, type, owner and
      `+<n> hidden link(s)` on separate lines; the search result with a wider border) and one styled
      edge per edge.
    - Files are named `architecture-<env>-<yyyy-mm-dd>.svg|.png|.mmd|.drawio` (the local date;
      characters other than letters, digits, `.`, `_` and `-` in the environment become `-`). They
      are built in the browser: nothing is uploaded.
  - Environment: the `env` parameter, or the first environment when it is missing (the URL is left
    as it is). Choosing another sets `?env=` as a new history entry.
  - Add node (SPEC-landscape-view-02): editors and admins see an "Add node" button after the
    Environment selector, and the empty state adds an "Add a node" link; both go to
    `/nodes/new?env=<env>` once the environment is a known one. Viewers, and everyone while
    `GET /api/v1/me` loads or fails, see neither. This hides links and nothing more: it is not access
    control, the API checks the role and the owner team.
  - Deleted: after a delete (on the node page or the edit page) the landscape of the node's
    environment opens with a status "<name> was deleted" above it. The name travels only in the
    router's navigation state, never in the URL, so the next landscape navigation drops it.
  - Scale (NFR-005): beyond 500 nodes, names, types, owners and edge labels show only from zoom 0.6;
    below it each node shows only its icon. Only the visible part of the canvas is rendered.
  - States: "Loading the landscape…" over a skeleton; "Environment <env> doesn't exist" (with the
    selector still there) for an environment not in `GET /api/v1/environments` or a `422`; "Nothing
    modelled in <env> yet" for an empty graph (with "Add a node" for editors and admins); "No environments are configured"; "Couldn't load the
    landscape" with "Try again" on an error.

- **`/nodes/new?env=`**: the Add node form (`specs/003_editing-history.md`, SPEC-editing-history-01;
  `specs/002_model.md`, SPEC-model-03, -05, -10 and -11), saved with `POST /api/v1/nodes`. Without
  the editor or admin role the page says "You need the editor role to add a node". While
  `GET /api/v1/environments` and `GET /api/v1/types` load it says "Loading the form…"; if either
  fails, "Couldn't load the form" with "Try again".
  - Fields, in order, "Fields marked * are required" above them: Environment * (the environments in
    the API's order; preselected from `env` when it is a known one, otherwise "Choose an
    environment"), Type * ("Choose a type", then one group per kind that has types: Application,
    Infrastructure, Network, External, Team, each sorted by name), Id * (checked as typed against
    `^[a-z0-9][a-z0-9-]{1,62}$`: "Use 2–63 lowercase letters, digits or hyphens, starting with a
    letter or digit"; Save with an empty or invalid id sends nothing and focuses it), Name *,
    Description, Owner * ("Choose a team"; every team for an admin, the user's own teams by name for
    an editor; an editor in no team gets a disabled select with "You aren't in any team; ask an
    admin to add you to one", and Save is disabled), and Tags.
  - Tags and array attributes are chip inputs: Enter adds the trimmed text as a chip (never
    submitting), each chip has a "Remove <value>" button, and text left in the input is added on
    Save.
  - Attributes: one field per property of the type's `attributes_schema`, sorted by name and
    labelled with it: a string as a text input, a number as a number input with its `minimum` and
    `maximum`, either with `enum` as a select ("Not set", then the values; `lifecycle` as Planned,
    Active, Deprecated, Retired and `criticality` as Critical, High, Medium, Low), a boolean as a
    checkbox and an array of strings as a chip input; other shapes are not shown. A required
    property has `aria-required` and a `*`. Values are kept by name when the type changes, and the
    body sends only the selected type's set attributes (booleans always). No value is ever logged.
  - Errors: a `422` shows each message under its field (`body.<field>`, `body.tags[<i>]`,
    `body.attributes.<name>[<i>]`) with `aria-invalid`, and an alert "Fix these fields" lists every
    error, a field's as a button that focuses it, any other as text. A secret
    (`/problems/secret-detected`) shows "This looks like a secret; secrets must not be stored in
    Architecture E2E", never the value. A `409` shows "A node with id <id> already exists in <env>"
    at the id and in the alert; a `403` the problem's detail (or "You can't add a node for this
    team"); anything else "Couldn't add the node". Save is disabled while saving, and success opens
    `/nodes/<env>/<id>`.
  - Cancel sends nothing: it goes back when the page was reached in the app, otherwise to the
    landscape of the selected environment (`/?env=<env>`, or `/`).

- **`/nodes/:env/:id/edit`**: the Add node form for an existing node (`specs/003_editing-history.md`,
  SPEC-editing-history-02, -04 and -05), saved with `PATCH /api/v1/nodes/{environment}/{id}` and
  `If-Match: "<version>"` of the node the form was loaded from. While `GET /api/v1/me` loads or fails
  it shows nothing; while the node, the environments and the types load, "Loading the form…"; an
  unknown node shows "Node <env>/<id> not found" with "Go to the landscape" (as the node page);
  any other load failure "Couldn't load the form" with "Try again", which loads what failed again.
  Anyone but an admin or an editor whose teams include the node's owner gets no form, only "You
  can't edit this node. Owned by <team>". The API stays the access control.
  - The heading is "Edit <name>", with "Delete" next to it (the node page's Delete, confirmation
    and outcomes included).
  - Environment, Type and Id are read-only text inputs showing the environment's name, the type's
    name (its id when the type is unknown) and the id; the id isn't checked. Name, Description,
    Owner, Tags and the type's attribute fields start from the node's values (numbers as their
    text); the owners are listed as on `/nodes/new`, and the node's own owner is always one of them.
  - A node whose source is `yaml` shows "This node is managed by YAML; your change will be
    overwritten by the next push." above the fields.
  - Save always sends `name`, `description` (empty clears it), `owner`, `tags` (`[]` clears them)
    and `attributes`. `PATCH` replaces every attribute, so the node's attributes the form doesn't
    render (no field, or a value that doesn't fit its field) are sent back unchanged with the
    form's. Chip text left in an input is added on Save. Success opens `/nodes/<env>/<id>`.
  - Errors: a `422` and a secret show as on `/nodes/new`; a `403` the problem's detail (or "You
    can't edit this node"); anything else but a `412` "Couldn't save the node". Save is disabled
    while saving.
  - Stale: a `412` on Save or Delete shows "Someone else changed this node since you opened it."
    with "Reload", which loads the node again and resets the whole form (values and version) to it,
    discarding unsaved input.
  - Cancel sends nothing: it goes back when the page was reached in the app, otherwise to
    `/nodes/<env>/<id>`.

- **`/nodes/:env/:id`**: one node's page (`specs/006_app-focus-view.md`, SPEC-app-focus-view-01,
  -04 and -05), from `GET /api/v1/nodes/{environment}/{id}`. The landscape's side panel ("Focus")
  and a double-click on a canvas node open it, as do the Edges tab's links, a saved Add node form,
  and the edit page's Save and Cancel.
  - Details: the name as a heading, then Id, Environment, Kind, Type, Owner team (type and team
    ids), Tags (a list, or "None"), Description ("None" when empty), Source and Last change, both
    relative ("3 days ago") and absolute in the browser's locale and time zone, in a `<time>`.
  - Attributes: one term per attribute, sorted by key, or "No attributes". A string shows as is,
    any other value as JSON (`443`). `criticality` (`critical`, `high`, `medium`, `low`) shows the
    impact view's criticality badge, and a `retired` lifecycle its value with the `Retired` label.
    Values are only ever rendered as text, never as HTML or links, and never logged (NFR-001).
  - Impact: a link to `/impact/<env>/<id>`.
  - Edit and Delete (SPEC-identity-access-05, SPEC-editing-history-04): next to Impact, an admin,
    or an editor whose teams include the node's owner, gets an "Edit" link to
    `/nodes/<env>/<id>/edit` and a "Delete" button; everyone else, and everyone while
    `GET /api/v1/me` loads or fails, sees "Owned by <team>" (the team's name from
    `GET /api/v1/teams`, its id until that answers). This hides actions and nothing more: the API is
    the access control.
  - Delete opens a confirmation in the page (an `alertdialog`, never the browser's `confirm()`)
    named by its question, and focus moves to its "Cancel". It counts the node's edges from
    `GET /api/v1/edges` (`from=` and `to=`, every page; distinct edge uids, so a self-loop counts
    once): while they load it says "Counting edges…" and its Delete is disabled; if they fail,
    "Couldn't count the edges" with "Try again" and no enabled Delete. Then it asks "Delete <name>?
    This also removes <n> edges." ("1 edge" for one). Cancel, or Escape, closes it and gives focus
    back to "Delete". Confirming sends `DELETE /api/v1/nodes/{environment}/{id}` with
    `If-Match: "<version>"` of the node shown, disabled while it runs; a `204` opens `/?env=<env>`
    with "<name> was deleted". A `403` shows the problem's detail (or "You can't delete this
    node"), anything else but a `412` "Couldn't delete the node".
  - Stale (SPEC-editing-history-05): a `412` closes the confirmation and shows "Someone else changed
    this node since you opened it." with "Reload", which loads the node again so the page shows
    the newer values and the newer version.
  - Tabs: Overview, Edges and History, a WAI-ARIA tablist (arrow keys, Home and End select a tab).
    The active tab lives only in `?tab=` (`edges`, `history`; none or an unknown value is
    Overview), replacing the history entry and keeping other parameters.
  - Overview tab: the focus graph, from
    `GET /api/v1/nodes/{environment}/{id}/neighbourhood?depth=<n>`, as columns of links in plain
    HTML (no canvas). "Called by / depended on by" (incoming `calls`, `depends_on`) comes before
    the node, then "Calls / depends on" (outgoing `calls`, `depends_on`), "Runs on", "Stores data
    in", "Owned by" (outgoing `runs_on`, `stores_data_in`, `owned_by`) and "Other links": every
    other edge of the node, each labelled with its type and direction (`audits (outgoing)`,
    `routes_via (incoming)`). Outgoing `routes_via` is not shown. A
    neighbour sits in each column one of the node's edges places it in, as its name (a link to its
    page), type and owner team; an empty column says "None". Nodes 2 or 3 hops away are nested,
    once, under a direct neighbour on one of their shortest one-direction paths, with "2 hops" or
    "3 hops"; the first column, then the smallest neighbour id, wins a tie. Columns order their
    neighbours by name, then id. The "Depth" control (1, 2, 3) lives in `?depth=` (absent or any
    other value is 1), replacing the history entry and keeping other parameters. It loads only on
    the Overview and Edges tabs, after the node has loaded. "Loading the focus graph…" while it loads;
    "Couldn't load the focus graph" with "Try again" on an error; "This node has no links yet",
    without the Depth control, when the node has no neighbours.
  - Network paths (SPEC-app-focus-view-02): each node the node `calls` gets, under it in "Calls /
    depends on", its network path from the neighbourhood's `paths`: a list named "Network path to
    <target>" of links to each node's page, the node, each network node in order, then the target,
    separated by "→" (an element not among the neighbours shows its id). Without a path it says
    "No network path modelled". Entries reached only by `depends_on`, and other columns, show none.
  - Edges tab (NFR-006, the list alternative to the focus graph): "Outgoing" and "Incoming" tables
    with Type, To or From (a link to that node's page) and Attributes ("None" when empty), from
    `GET /api/v1/edges?environment=&from=` / `&to=` with `limit=500`, following every `next_cursor`
    in one request each. They load only on the Edges tab, after the node has loaded. An empty
    direction says "No outgoing edges" or "No incoming edges". "Loading edges…" while they load;
    "Couldn't load the edges" with "Try again" (both directions) on an error.
    - Outgoing has a "Network path" column after Attributes: the same path or "No network path
      modelled" for `calls` rows, empty for the others. It comes from the Overview's neighbourhood
      query at the page's depth, which the Edges tab also loads; while it loads `calls` cells say
      "Loading…", and on an error "Couldn't load the network path".
    - Who sees the actions (SPEC-identity-access-05, SPEC-editing-history-03): the users who get
      the node's Edit and Delete also get an "Add edge" button above Outgoing, and an Actions
      column on Outgoing with "Edit" and "Delete" on each row, named "Edit <type> edge to <target>"
      and "Delete <type> edge to <target>" (the type's name from `GET /api/v1/types`, the target's
      name from `GET /api/v1/graph`; their ids until those answer). Everyone else, and everyone
      while `GET /api/v1/me` loads or fails, gets none of them. Incoming edges belong to their
      source's owner: they never have Edit or Delete, and each row says "Managed by <team>" (the
      source's owner from the graph, the team's name from `GET /api/v1/teams`), or "Managed by the
      owner of <id>" while the graph is unknown.
    - Add edge opens a form named "Add edge" above Outgoing; one edge form (add or edit) is open
      at a time, and Cancel closes it without a request and gives focus back to the button that
      opened it. "Edge type" lists, by name, every edge type with an allowed pair from the node's
      kind ("Loading edge types…", "Couldn't load the edge types" with "Try again", or "No edge
      types start from a <kind> node" without Save). "Target node" is a combobox (arrow keys,
      Enter, Escape), disabled with "Choose an edge type first" until a type is chosen; it sends
      `GET /api/v1/nodes?environment=<env>&kind=<kind>&q=&limit=20` once per target kind the
      type allows from the node's kind, merges the answers (by name, then id, at most 20) and
      offers each node's name, id and type ("Searching…", "Couldn't search nodes", "No matching
      nodes"). A chosen node shows as "<name> (<id>)"; a type change clears a target of a kind the
      new type doesn't allow. The type's attribute fields follow, as on the node form. Save sends
      `POST /api/v1/edges` with `environment`, `type`, `from` (this node), `to` and the set
      `attributes`; without a type or a target it says "Choose an edge type" or "Choose a target
      node" and sends nothing.
    - Errors, as on the node form: a `422`'s errors by field (`body.type`, `body.to`,
      `body.attributes.<name>`) and in a "Fix these fields" summary, others as text; a secret's
      fixed message instead of the API's; a `409` "This edge already exists" at Target node; a
      `403` its detail (or "You can't change this node's edges"); anything else "Couldn't add the
      edge" or "Couldn't save the edge". No value is ever shown in an error or logged (NFR-001).
    - Edit opens the same form, named "Edit <type> edge to <target>", with Edge type and Target
      node read-only and the attributes from the edge. Save sends `PATCH /api/v1/edges/{uid}` with
      `If-Match: "<version>"` and every attribute, the ones the form can't render unchanged.
    - Delete opens an `alertdialog` under the row, "Delete the <type> edge to <target>?", with
      focus on "Cancel"; Cancel or Escape closes it and gives focus back to the row's Delete.
      Confirming sends `DELETE /api/v1/edges/{uid}` with `If-Match: "<version>"`, disabled while
      it runs; a `204` closes it and moves focus to "Add edge". A `403` shows its detail (or "You
      can't delete this edge"), anything else but a `412` "Couldn't delete the edge".
    - Stale (SPEC-editing-history-05): a `412` on an edit or a delete closes the form or dialog
      and shows "Someone else changed this edge since you opened it." with "Reload", which loads
      both directions again and, for an edit, reopens the form with the edge's newer values and
      version (unsaved input is discarded).
    - After a create, update or delete, the app refetches the environment's edges (both
      directions, on every node page), its landscape graph, the focus graphs and the History tabs.
  - History tab (`specs/003_editing-history.md`, SPEC-editing-history-07): the change entries of
    the node and its edges, newest first, from `GET /api/v1/history?entity=node&environment=&id=`
    with `limit=50`; "Load more" sends the last page's `next_cursor` as `cursor` and appends the
    next 50, disabled while it loads and gone once `next_cursor` is null. It loads only on the
    History tab, after the node has loaded. Each entry shows when (relative, in a `<time>` that
    can be focused, with the absolute time as its `title` and in its text for screen readers),
    who (the actor's name, "(service)" for a service account), what ("Updated node", "Created
    edge depends_on orders-api → payments-db", the edge read from `after`, or `before` when
    deleted) and the source (`ui`, `api`, `yaml`, `discovery`, `import`). An update adds a Field,
    Before, After table of the fields that changed: top-level fields as whole values (`tags`
    included), then attributes key by key as `attributes.<key>`, never `version`, `updated_at` or
    `created_at`; a string shows as is, any other value as JSON, a missing one as "None"; "No
    field changes" when nothing else changed. Values are only ever text, never HTML or links, and
    never logged (NFR-001). "No changes recorded" when empty, "Loading history…" while it loads,
    "Couldn't load the history" with "Try again" on an error (below the loaded entries when
    "Load more" fails).
  - States: "Loading <id>…"; "Node <env>/<id> not found" with "Go to the landscape" on a `404`;
    "Couldn't load node <id>" with "Try again" on any other error (never the API's problem text).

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
  - Outcomes (`SPEC-change-management-02`, `-03`, `-12`): the same users see "Mark as implemented"
    and "Mark as failed" next to "Cancel change request" on an approved CR. "Mark as implemented"
    opens an inline form whose "Conditions" fieldset has one checkbox per condition, "I confirm
    this condition was met: <text>"; submitting with one unticked sends nothing and shows "Confirm
    every condition" on the fieldset (`aria-invalid`, `aria-describedby`) with the alert "Fix the
    highlighted fields". Without conditions it asks "Mark this change request as implemented?".
    It sends `{to: "implemented", acknowledged_conditions: [<every id>]}` ("Mark as implemented"
    or "Back"). "Mark as failed" asks "What happened? Was it rolled back?" (required: a blank note
    sends nothing and shows "Describe what happened") and sends `{to: "failed", note}`; a secret
    the API finds shows "looks like a secret" under the field. On an implemented or failed CR,
    "Close" shows to those users and to any user with the `cab` role (not a service account); it
    asks "Close this change request? Nothing about it can change afterwards." ("Close change
    request" or "Keep it open") and sends `{to: "closed"}`. A closed or cancelled CR shows no
    action. The `412`, `409` and `422` messages above cover these actions too.
  - Timeline (`SPEC-change-management-10`): a section "Timeline" lists each status change of the
    CR's `timeline`, oldest first: the status, "by <name>, <time>" and the note when there is one
    (a fail note, or the CAB's reason for an approval or rejection).
  - Approvals panel (`SPEC-change-management-07` to `-10`): a CR that has `required_approvals`
    shows a section "Approvals" with one row per approver, the CAB first: "CAB" or the team id,
    `Pending`, `Approved`, `Approved with conditions` or `Rejected` (a team's reject on a submitted
    CR is an objection the CAB sees), then for a decided one "by <name>", when, its conditions as
    a list or its reason. With no team row it says "No other team is impacted; only CAB approval
    is needed". On an approved CR it names the teams the CAB overrode ("Approved by the CAB while
    these teams were pending: …" and "… objected: …"). On an approved, implemented, failed or
    closed CR it lists every condition under "Conditions" with "set by <name>" and "(CAB)" or
    "(team <team>)", and once the CR was marked implemented "acknowledged by <name>, <time>".
  - Decision form: on a submitted CR, a row the user may decide for (as the API checks it: a user,
    not a service account, who is not the requester; the CAB row with the `cab` role, a team's row
    as an editor of that team, also after it decided) shows "Approve", "Approve with conditions"
    and "Reject"; everyone else sees no buttons. Each opens an inline form: "Conditions" (one per
    non-blank line) for approve with conditions, and "Reason", required for a reject and for a CAB
    approval while a team is pending or objected (the form names those teams), optional
    otherwise. "Record decision" sends `POST /api/v1/change-requests/{id}/decisions`; "Cancel"
    closes it. Missing conditions or reason show "Add at least one condition" / "Give a reason"
    under the field before anything is sent, and the API's `422` (`body.conditions[...]`,
    `body.reason`, `body.team`, "looks like a secret" for a secret) the same way, with
    `aria-invalid`, `aria-describedby` and the alert "Fix the highlighted fields". A `403` says
    "You can't decide for this approver"; a `409` "The CAB has already decided, or this change
    request is no longer submitted" with "Reload".

- **`/approvals`**: "My approvals", the submitted CRs waiting for the user's decision
  (`GET /api/v1/change-requests?awaiting=me`), in the same table as `/changes` with "Load more".
  States: "Loading approvals…"; "Couldn't load approvals" with "Try again"; "Nothing waiting for
  your decision".

- **`/admin/*`** (`specs/008_admin.md`, SPEC-admin-07): the admin area. While `GET /api/v1/me`
  loads it shows "Loading…". A user without the `admin` role, or whose `/me` failed, gets only
  "You need the admin role" on every `/admin` path, known or not: no admin content and no
  sub-navigation. This hides pages and nothing more: it is not access control, the API checks the
  role. For admins, an "Admin" sub-navigation (styled like the Main navigation, `aria-current="page"`
  on the current entry) lists Teams, Environments, Types and Audit; `/admin` redirects to `/admin/teams`, and an unknown admin path
  shows "Page not found".
- **`/admin/teams`** (SPEC-admin-04): "Teams", with the explanation "Team ids must match the
  Keycloak group names; a user's `teams` claim only grants rights on teams that exist here.", and a
  table of every team (`GET /api/v1/teams`, by id) with Id, Name and Node count (nodes owned across
  all environments). States: "Loading teams…"; "Couldn't load teams" with "Try again"; "No teams
  yet". After each write the list refreshes.
  - "Add a team": Id (checked as typed against the node id rule, "Use 2–63 lowercase letters,
    digits or hyphens, starting with a letter or digit") and Name ("Enter a name" when empty); an
    invalid field sends nothing. "Create team" (disabled while saving) sends `POST /api/v1/teams`
    and clears the form. A `409` shows "A team with id <id> already exists" at Id, a `422` its
    messages under their fields, anything else "Couldn't create the team". The form also shows when
    there are no teams.
  - "Rename <name>" turns the name into a "Name of <id>" input with "Save" and "Cancel"; the id is
    never editable. An empty name shows "Enter a name", an unchanged one just closes the editor,
    Escape or Cancel closes it without sending. Save sends `PATCH /api/v1/teams/{id}` with the
    name; a `404` shows "Team <id> no longer exists", a `422` the field's message, anything else
    "Couldn't rename the team".
  - "Delete <name>" is enabled only for a team that owns no nodes; otherwise it is disabled and
    described as "The team still owns nodes". It asks in the page "Delete team <name>?" with
    "Delete team" (sends `DELETE /api/v1/teams/{id}`) and "Keep it" (sends nothing). A
    `409 /problems/in-use` shows "<name> still owns <count> nodes", a `404` just refreshes the
    list, anything else shows "Couldn't delete the team".
- **`/admin/environments`** (SPEC-admin-05): "Environments", with the note "The first environment
  is the default on the landscape.", and a table of every environment in its configured order
  (`GET /api/v1/environments`, by sort) with Id, Name and Order (the 1-based position in the list,
  not the raw sort). States: "Loading environments…"; "Couldn't load environments" with "Try
  again"; "No environments yet". After each write, failed or not, the environments list refreshes,
  so the landscape's environment picker and its default follow without a reload.
  - Reorder: each row has "Move <name> up" and "Move <name> down", which send
    `POST /api/v1/environments/{id}/swap` with the previous or next row's id as `with`; the rows
    show the refetched list, nothing moves before that. "Move <name> up" is disabled on the first
    row (described "Already first") and "Move <name> down" on the last ("Already last"); both of a
    row's moves are disabled while its move is pending. After a move, focus stays on the row's
    button for the same direction, or on its other move button when the row reached the top or
    bottom. Any failure shows "Couldn't reorder environments. Try again."; starting another move,
    rename or delete clears it.
  - "Add an environment": Id (checked as typed against the node id rule) and Name ("Enter a name"
    when empty); an invalid field sends nothing. "Create environment" (disabled while saving) sends
    `POST /api/v1/environments` with the id, the name and a `sort` one past the highest loaded (`1`
    for an empty list), so the new environment goes last, and clears the form. A
    `409 /problems/conflict` shows "An environment with id <id> already exists" at Id when the
    refreshed list has that id, and "Couldn't add the environment" otherwise (the sort was taken
    meanwhile); a `422` shows its messages under their fields, anything else "Couldn't add the
    environment". The form also shows when there are no environments.
  - "Rename <name>" turns the name into a "Name of <id>" input with "Save" and "Cancel"; the id is
    never editable. An empty name shows "Enter a name", an unchanged one just closes the editor,
    Escape or Cancel closes it without sending and returns focus to Rename. Save sends
    `PATCH /api/v1/environments/{id}` with the name only; a `404` shows "Environment <id> no longer
    exists", a `422` the field's message, anything else "Couldn't rename the environment".
  - "Delete <name>" is always enabled (the list has no node count). It asks in the row "Delete
    environment <name>?" with "Delete environment" (sends `DELETE /api/v1/environments/{id}`) and
    "Keep it" (sends nothing; Escape too). A `409 /problems/in-use` shows "<name> still holds
    <count> nodes; it can only be deleted when empty" ("1 node" for one), a `404` just refreshes
    the list, anything else shows "Couldn't delete the environment".
- **`/admin/types`** (SPEC-admin-01..03): "Types", from `GET /api/v1/types`. "Node types" has one
  table per kind (Application, Infrastructure, Network, External, Team; empty kinds left out) and
  "Edge types" one table, each with Name, Id, Built-in (a "Built-in" badge for built-in types) and
  Attributes (the number of properties in its schema), sorted by name. States: "Loading types…";
  "Couldn't load types" with "Try again"; "No types yet". After each write the list refreshes.
  - "Add a node type" and "Add an edge type" open an in-page form with "Create node type" /
    "Create edge type" and "Cancel". A node type has Id (the node id rule), Kind and Name; an edge
    type Id ("Use 2–63 lowercase letters, digits or underscores, starting with a letter"), Name and
    Allowed pairs (From kind → To kind rows with "Remove pair", "Add pair"; it starts with
    Application → Application). Both have the attribute editor. "Enter a name", "Add at least one
    pair" and "Each pair must be different" block sending. `POST
    /api/v1/admin/types/{node-types|edge-types}` sends the whole type; no attributes is
    `{"type":"object","properties":{}}`.
  - "Edit <name>" opens the same form, "Edit <name>", with Id (and Kind) as text. "Save" sends
    `PATCH .../{id}` with only what changed (name, attributes_schema, allowed), and nothing when
    nothing did. One form is open at a time, above the tables: opening it scrolls to it and moves
    focus to its heading, and closing it returns focus to the button that opened it.
  - The attribute editor reads and writes the schema subset (SPEC-model-03): per attribute Field
    name, Data type (String, Number, Boolean, List of strings), Enum values (String and Number),
    Minimum and Maximum (Number), Required and "Remove <name>"; changing the type drops the
    settings it doesn't allow. "Add attribute", "Add lifecycle" and "Add criticality" (disabled once
    present) add rows; a preset shows its fixed values, can't be required and is written in its
    fixed shape (SPEC-model-11). A loaded schema's `additionalProperties` is written back
    unchanged. Checks before sending: "Enter a field name", "Each field name must be unique", "Use
    the <name> preset for this field", "Enter a number", "Minimum must not be above maximum". On a
    built-in type the existing attributes' Field name and Remove are disabled and described as
    "Built-in types can't lose or rename attributes"; new rows stay editable.
  - "Delete <name>" is disabled on built-in types ("Built-in types can't be deleted"). It asks
    "Delete type <name>?" with "Delete type" (sends `DELETE .../{id}`) and "Keep it" (or Escape;
    sends nothing).
  - Errors ("node(s)" for node types, "edge(s)" for edge types): a `422` (secret-detected
    included) shows each message under Id, Kind, Name, Allowed pairs, the attribute row it names
    or the editor's top, others in the form's alert. A `409 /problems/conflict` with a count on
    Save shows "<count> existing nodes would fail this schema. Make the new field optional or fix
    those nodes first."; without one "A node type with id <id> already exists" at Id on create and
    "Built-in types can't lose attributes" on Save; on delete "Built-in types can't be deleted". A
    `409 /problems/in-use` on delete shows "<count> nodes still use this type". A `404` on Save or
    delete shows "Type <id> no longer exists" and closes the form. Anything else: "Couldn't create
    the type", "Couldn't save the type" or "Couldn't delete the type". Editing a field clears the
    form's server errors.
- **`/admin/audit`** (SPEC-admin-06): "Audit", every change in the change log, newest first, from
  `GET /api/v1/history` with only the filters that are set, 50 at a time with "Load more"
  (disabled while loading).
  - Filters: Actor (exact match on the username or subject), Entity ("Any", Node, Edge, Type,
    Team, Environment, Change request), Source ("Any", ui, api, yaml, discovery, import), From and
    To (dates). "Apply" writes the set ones to the URL as `actor`, `entity`, `source`, `from` and
    `to` (`YYYY-MM-DD`) and drops the empty ones, so a link reproduces the view and Back restores
    the previous one. The form fills from the URL; an unknown entity or source, or a malformed
    date, is ignored. From is sent as local midnight of its day and To as local midnight of the
    next day (RFC 3339), so both days are included. From after To shows "From must be on or before
    To" and sends nothing.
  - Each entry shows when (the absolute time in a `<time>`), who (" (service)" after a service
    account), the action (Created, Updated, Deleted), the entity and its key, and the source.
    "Show changes" / "Hide changes" (`aria-expanded`) reveals the same Field / Before / After diff
    as the History tab, for creates and deletes too ("None" on the missing side). Values are text
    only.
  - States: "Loading changes…"; "Couldn't load the changes" with "Try again" (first or next page);
    "No changes match these filters".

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
(`factory/checks/arch-web.sh`). The image workflow (`.github/workflows/image.yml`) builds the
container image next to it (see *Container image*):

```bash
pnpm install --frozen-lockfile
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

Tests don't depend on finishing within 1 s under CPU load: Testing Library's async timeout
(`findBy*`, `waitFor`) is 3 s, set in `src/test/setup.ts`, and Vitest's per-test timeout is 10 s,
set in `vite.config.ts`. Don't pass a `timeout` to single queries.

## End-to-end tests

A Playwright suite in `e2e/` (Chromium only) signs in through Keycloak as `viewer` and `editor` and
checks read-only flows on the sample graph: the landscape, search, a node page and the impact view.
It writes nothing to the model. It needs the hub's local stack:

```bash
# in the hub
dev/bin/stack up arch-api          # Postgres, Keycloak and the API on 8080
dev/bin/apply-env arch-web         # the VITE_* values in .env
# on an empty database, in arch-api: go run ./cmd/arch-api seed --sample
```

Then, in this repo:

```bash
pnpm exec playwright install chromium   # once
pnpm e2e
```

`pnpm e2e` reuses a dev server on <http://localhost:5173> (the stack's `arch-web` profile or a running
`pnpm dev`) or starts one; the realm's `arch-web` client accepts only that origin. The sign-in state
(`e2e/.auth/`), `test-results/` and `playwright-report/` are git-ignored: they hold Keycloak cookies
and access tokens.

The suite is not part of the checks above or `ci.yml`, and does not run in CI yet.

## Documents

In the hub's `docs/`: specs `specs/001_identity-access.md`, `specs/002_model.md`,
`specs/003_editing-history.md`, `specs/005_landscape-view.md`,
`specs/006_app-focus-view.md`, `specs/007_impact-analysis.md`, `specs/008_admin.md`,
`specs/009_operations.md` and `specs/010_change-management.md`; ADRs `adr/0007` (frontend stack),
`adr/0008` (Keycloak), `adr/0009` (hosting and deployment), `adr/0010` (CI), `adr/0011`
(observability, `traceparent`) and `adr/0013` (runtime versions).
