import { Routes, Route, Navigate } from "react-router-dom";
import AppLayout from "./applayout";
import ViewerPage from "./viewerPage";

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/viewer" replace />} />
        <Route path="/viewer" element={<ViewerPage />} />
        <Route path="/user" element={<div className="text-zinc-300">User</div>} />
        <Route path="/edu" element={<div className="text-zinc-300">Education</div>} />
        <Route path="/edu/lessons" element={<div className="text-zinc-300">Lessons</div>} />
        <Route path="/edu/quizzes" element={<div className="text-zinc-300">Quizzes</div>} />
      </Route>
    </Routes>
  );
}
