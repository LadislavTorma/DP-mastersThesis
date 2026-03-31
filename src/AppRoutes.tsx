// React Router components:
// - Routes/Route define the routing table
// - Navigate is used for redirects
import { Routes, Route, Navigate } from "react-router-dom";

// App layout (typically contains Sidebar + Outlet for content)
import AppLayout from "./AppLayout";

// Page/view for DICOM viewer
import ViewerPage from "./ViewerPage";
import AboutPage from "./AboutPage";
import TestingPage from "./TestingPage";
import LearningPage from "./education/LearningPage";
import TestingMeasuringPage from "./education/TestingMeasuringPage";
import TestingSegmentationPage from "./education/TestingSegmentationPage";
import TestingMprPage from "./education/TestingMprPage";
import LoginPage from "./pages/LoginPage";
import StudentDashboardPage from "./pages/StudentDashboardPage";
import { RequireAuth, RoleHomeRedirect } from "./auth/RouteGuards";

function Placeholder({ title }: { title: string }) {
  // Simple placeholder component for pages that are not implemented yet.
  // Keeps routing and navigation working during development.
  return (
    <div className="h-full min-h-0 rounded-2xl border border-white/10 bg-white/[0.04] p-6">
      <div className="text-xl font-semibold">{title}</div>
      <div className="mt-2 text-sm opacity-70">Placeholder</div>
    </div>
  );
}

export default function AppRoutes() {
  // Central definition of all app routes.
  // All nested routes are wrapped in AppLayout to keep a consistent layout.
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Route without path = "layout route"; its element always renders and uses <Outlet /> inside */}
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        {/* Default home URL redirects to viewer */}
        <Route path="/" element={<RoleHomeRedirect />} />

        {/* Main pages */}
        <Route path="/about" element={<AboutPage />} />
        <Route path="/user" element={<StudentDashboardPage />} />
        <Route path="/viewer" element={<ViewerPage />} />

        {/* /education is a section; opening it redirects to the default subpage */}
        <Route path="/education" element={<Navigate to="/education/learning" replace />} />

        {/* Education section subpages */}
        <Route
          path="/education/learning"
          element={<LearningPage />}
        />
        <Route
          path="/education/testing"
          element={<TestingPage />}
        />

        <Route
          path="/education/testing/measuring"
          element={<TestingMeasuringPage />}
        />
        <Route
          path="/education/testing/segmentation"
          element={<TestingSegmentationPage />}
        />
        <Route
          path="/education/testing/mpr"
          element={<TestingMprPage />}
        />

        {/* Catch-all: everything else falls back to "Not found" */}
        <Route path="*" element={<Placeholder title="Not found" />} />
      </Route>
    </Routes>
  );
}
