import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";

import { AdminLayout } from "./admin/AdminLayout";
import { AuditPage } from "./admin/AuditPage";
import { EnvironmentsPage } from "./admin/EnvironmentsPage";
import { TeamsPage } from "./admin/TeamsPage";
import { TypesPage } from "./admin/TypesPage";
import { ApiProvider } from "./api/ApiProvider";
import { AuthProvider } from "./auth/AuthProvider";
import { RequireAuth } from "./auth/RequireAuth";
import { type AuthClient, callbackPath } from "./auth/userManager";
import { ApprovalsPage } from "./changes/ApprovalsPage";
import { ChangeListPage } from "./changes/ChangeListPage";
import { ChangeRequestPage } from "./changes/ChangeRequestPage";
import { NewChangeRequestPage } from "./changes/NewChangeRequestPage";
import { NotFound } from "./components/NotFound";
import { Shell } from "./components/Shell";
import type { AppConfig } from "./config";
import { ImpactPage } from "./impact/ImpactPage";
import { LandscapePage } from "./landscape/LandscapePage";
import { EditNodePage } from "./nodes/EditNodePage";
import { NewNodePage } from "./nodes/NewNodePage";
import { NodePage } from "./nodes/NodePage";
import { AuthCallback } from "./routes/AuthCallback";

function createAppRouter() {
  return createBrowserRouter([
    { path: callbackPath, element: <AuthCallback /> },
    {
      path: "/",
      element: (
        <RequireAuth>
          <Shell />
        </RequireAuth>
      ),
      children: [
        { index: true, element: <LandscapePage /> },
        { path: "landscape", element: <LandscapePage /> },
        { path: "impact/:env/:id", element: <ImpactPage /> },
        { path: "nodes/new", element: <NewNodePage /> },
        { path: "nodes/:env/:id", element: <NodePage /> },
        { path: "nodes/:env/:id/edit", element: <EditNodePage /> },
        { path: "changes", element: <ChangeListPage /> },
        { path: "changes/new", element: <NewChangeRequestPage /> },
        { path: "changes/:id", element: <ChangeRequestPage /> },
        { path: "approvals", element: <ApprovalsPage /> },
        {
          // The admin layout's role guard runs before its children match. [SPEC-admin-07]
          path: "admin",
          element: <AdminLayout />,
          children: [
            { index: true, element: <Navigate to="/admin/teams" replace /> },
            { path: "teams", element: <TeamsPage /> },
            { path: "environments", element: <EnvironmentsPage /> },
            { path: "types", element: <TypesPage /> },
            { path: "audit", element: <AuditPage /> },
            { path: "*", element: <NotFound /> },
          ],
        },
        { path: "*", element: <NotFound /> },
      ],
    },
  ]);
}

export function App({ config, authClient }: { config: AppConfig; authClient: AuthClient }) {
  const [queryClient] = useState(() => new QueryClient());
  const [router] = useState(createAppRouter);
  return (
    <AuthProvider client={authClient}>
      <ApiProvider baseUrl={config.apiBaseUrl}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ApiProvider>
    </AuthProvider>
  );
}

export function NotConfigured({ missing }: { missing: string[] }) {
  return (
    <div role="alert" className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900">
      <p>Architecture E2E is not configured: missing {missing.join(", ")}</p>
    </div>
  );
}
