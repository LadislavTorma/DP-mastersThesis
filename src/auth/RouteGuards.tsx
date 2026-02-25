import { Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";

const shell =
  "h-full min-h-0 rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-sm text-zinc-200";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <div className={shell}>Načítavam používateľa...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function RoleHomeRedirect() {
  const { role, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return <div className={shell}>Načítavam rolu používateľa...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (role === "PROFESSOR" || role === "STUDENT") {
    return <Navigate to="/user" replace />;
  }

  return <Navigate to="/about" replace />;
}
