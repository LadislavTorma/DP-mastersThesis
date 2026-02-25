import { useEffect, useState } from "react";
import { apiRequest } from "../api/http";
import { useAuth } from "../auth/AuthContext";

type AttemptItem = {
  id: string;
  scorePercent: number;
  passedCount: number;
  totalTasks: number;
  startedAt?: string;
  finishedAt: string;
  durationSec?: number;
  test: {
    id: string;
    slug: string;
    title: string;
    modality: string;
  };
  user?: {
    id: string;
    email: string;
    fullName: string;
    role: "STUDENT" | "PROFESSOR";
  };
};

type AttemptsResponse = {
  stats: {
    count: number;
    avgScore: number;
    lastAttempt: {
      id: string;
      testId: string;
      testTitle: string;
      scorePercent: number;
      finishedAt: string;
    } | null;
  };
  attempts: AttemptItem[];
};

const card =
  "rounded-2xl border border-white/10 bg-white/[0.04] shadow-lg shadow-black/30";

function formatDate(value?: string) {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString();
}

export default function StudentDashboardPage() {
  const { token, role } = useAuth();
  const [data, setData] = useState<AttemptsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    const run = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const endpoint = role === "PROFESSOR" ? "/students/attempts" : "/students/me/attempts";
        const response = await apiRequest<AttemptsResponse>(endpoint, {
          token,
          signal: controller.signal,
        });
        setData(response);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Nepodarilo sa načítať dashboard");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void run();

    return () => controller.abort();
  }, [token, role]);

  const dashboardTitle = role === "PROFESSOR" ? "Professor dashboard" : "Student dashboard";
  const attemptsTitle = role === "PROFESSOR" ? "Zoznam pokusov všetkých študentov" : "Zoznam pokusov";

  return (
    <div className={`${card} h-full min-h-0 overflow-hidden`}>
      <div className="h-full min-h-0 overflow-auto p-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-zinc-50">{dashboardTitle}</h1>
        </div>

        {isLoading ? <div className="mt-4 text-sm text-zinc-300">Načítavam výsledky...</div> : null}
        {error ? (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        {!isLoading && !error && data ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="text-xs text-zinc-400">Počet pokusov</div>
                <div className="mt-1 text-xl font-semibold text-zinc-100">{data.stats.count}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="text-xs text-zinc-400">Priemerné skóre</div>
                <div className="mt-1 text-xl font-semibold text-zinc-100">
                  {data.stats.avgScore.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4 sm:col-span-2">
                <div className="text-xs text-zinc-400">Posledný výsledok</div>
                <div className="mt-1 text-sm text-zinc-100">
                  {data.stats.lastAttempt
                    ? `${data.stats.lastAttempt.testTitle}: ${data.stats.lastAttempt.scorePercent.toFixed(1)}% (${formatDate(
                        data.stats.lastAttempt.finishedAt
                      )})`
                    : "Zatiaľ bez pokusu"}
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-xl border border-white/10 bg-black/10 p-4">
              <div className="text-sm font-semibold text-zinc-100">{attemptsTitle}</div>
              {data.attempts.length === 0 ? (
                <div className="mt-3 text-sm text-zinc-400">Zatiaľ neexistujú žiadne pokusy.</div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="text-zinc-400">
                      <tr>
                        {role === "PROFESSOR" ? <th className="py-2 pr-3">Študent</th> : null}
                        <th className="py-2 pr-3">Test</th>
                        <th className="py-2 pr-3">Skóre</th>
                        <th className="py-2 pr-3">Úspešnosť</th>
                        <th className="py-2 pr-3">Dokončené</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.attempts.map((attempt) => (
                        <tr key={attempt.id} className="border-t border-white/10 text-zinc-200">
                          {role === "PROFESSOR" ? (
                            <td className="py-2 pr-3">{attempt.user?.fullName ?? attempt.user?.email ?? "-"}</td>
                          ) : null}
                          <td className="py-2 pr-3">{attempt.test.title}</td>
                          <td className="py-2 pr-3">{attempt.scorePercent.toFixed(1)}%</td>
                          <td className="py-2 pr-3">
                            {attempt.passedCount}/{attempt.totalTasks}
                          </td>
                          <td className="py-2 pr-3">{formatDate(attempt.finishedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
