// React Router komponenty:
// - Routes/Route definujú routing tabuľku
// - Navigate slúži na presmerovanie (redirect)
import { Routes, Route, Navigate } from "react-router-dom";

// Layout pre aplikáciu (typicky obsahuje Sidebar + Outlet pre obsah)
import AppLayout from "./AppLayout";

// Stránka/view pre DICOM viewer
import ViewerPage from "./viewerPage";
import AboutPage from "./AboutPage";
import TestingPage from "./TestingPage";
import LearningPage from "./education/LearningPage";
import TestingMeasuringPage from "./education/TestingMeasuringPage";
import TestingSegmentationPage from "./education/TestingSegmentationPage";
import TestingMprPage from "./education/TestingMprPage";
import TestingTbd2Page from "./education/TestingTbd2Page";
import LoginPage from "./pages/LoginPage";
import StudentDashboardPage from "./pages/StudentDashboardPage";
import { RequireAuth, RoleHomeRedirect } from "./auth/RouteGuards";

function Placeholder({ title }: { title: string }) {
  // Jednoduchý „placeholder“ komponent pre stránky, ktoré ešte nie sú implementované.
  // Používame ho, aby routing a navigácia fungovali aj počas vývoja.
  return (
    <div className="h-full min-h-0 rounded-2xl border border-white/10 bg-white/[0.04] p-6">
      <div className="text-xl font-semibold">{title}</div>
      <div className="mt-2 text-sm opacity-70">Placeholder</div>
    </div>
  );
}

export default function AppRoutes() {
  // Centrálna definícia všetkých route-ov aplikácie.
  // Všetky vnorené route-y sú obalené AppLayoutom, aby mali jednotný layout.
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Route bez path = "layout route"; jeho element sa renderuje vždy a vnútri používa <Outlet /> */}
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        {/* Predvolená domovská URL presmeruje na viewer */}
        <Route path="/" element={<RoleHomeRedirect />} />

        {/* Základné stránky */}
        <Route path="/about" element={<AboutPage />} />
        <Route path="/user" element={<StudentDashboardPage />} />
        <Route path="/viewer" element={<ViewerPage />} />

        {/* /education je „sekcia“; po otvorení presmerujeme na default podstránku */}
        <Route path="/education" element={<Navigate to="/education/learning" replace />} />

        {/* Podstránky sekcie Education */}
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
        <Route
          path="/education/testing/tbd-2"
          element={<TestingTbd2Page />}
        />

        {/* Catch-all: všetko ostatné spadne do "Not found" */}
        <Route path="*" element={<Placeholder title="Not found" />} />
      </Route>
    </Routes>
  );
}
