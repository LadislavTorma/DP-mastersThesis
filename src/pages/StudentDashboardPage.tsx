import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../api/http";
import { useAuth } from "../auth/AuthContext";
import { cardClass } from "../styles/commonClasses";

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

const card = cardClass;

const surfaceCard = "rounded-2xl border border-white/10 bg-black/20 p-4";
const labelClass = "text-xs font-medium tracking-wide text-zinc-400";

type PeriodFilter = "7d" | "30d" | "all";
type TestTypeFilter = "all" | "MPR" | "Measuring" | "Segmentation";

type TestTypeSummary = {
  type: Exclude<TestTypeFilter, "all">;
  label: string;
  attempts: AttemptItem[];
  avgScore: number;
  count: number;
};

type TrendStatus = "zlepsenie" | "stagnacia" | "pokles";

function safePercent(value: number) {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

function getAttemptDate(attempt: AttemptItem) {
  const source = attempt.finishedAt || attempt.startedAt;
  const value = source ? new Date(source) : null;
  if (!value || Number.isNaN(value.getTime())) {
    return new Date(0);
  }
  return value;
}

function sortAttemptsDesc(attempts: AttemptItem[]) {
  return [...attempts].sort((a, b) => getAttemptDate(b).getTime() - getAttemptDate(a).getTime());
}

function classifyTestType(attempt: AttemptItem): Exclude<TestTypeFilter, "all"> {
  const raw = `${attempt.test.slug} ${attempt.test.title} ${attempt.test.modality}`.toLowerCase();
  if (raw.includes("mpr")) return "MPR";
  if (raw.includes("measure")) return "Measuring";
  if (raw.includes("segment")) return "Segmentation";
  return "Segmentation";
}

function isSuccessfulAttempt(attempt: AttemptItem) {
  if (attempt.totalTasks <= 0) return attempt.scorePercent >= 70;
  return attempt.passedCount >= attempt.totalTasks;
}

function getTrendStatus(recentSeries: AttemptItem[]): { status: TrendStatus; message: string; delta: number } {
  if (recentSeries.length < 4) {
    return {
      status: "stagnacia",
      message: "We need more attempts to reliably determine the trend.",
      delta: 0,
    };
  }

  const latest = recentSeries.slice(0, 5);
  const previous = recentSeries.slice(5, 10);

  if (previous.length === 0) {
    return {
      status: "stagnacia",
      message: "We cannot yet compare the trend with the previous series.",
      delta: 0,
    };
  }

  const latestAvg = latest.reduce((acc, item) => acc + item.scorePercent, 0) / latest.length;
  const previousAvg = previous.reduce((acc, item) => acc + item.scorePercent, 0) / previous.length;
  const delta = latestAvg - previousAvg;

  if (delta >= 3) {
    return {
      status: "zlepsenie",
      message: `Improvement: last series is better by ${safePercent(delta)} p.p.`,
      delta,
    };
  }

  if (delta <= -3) {
    return {
      status: "pokles",
      message: `Decline: last series is worse by ${safePercent(Math.abs(delta))} p.p.`,
      delta,
    };
  }

  return {
    status: "stagnacia",
    message: "Stagnation: results are approximately at the same level.",
    delta,
  };
}

function ScoreTrendChart({ attempts }: { attempts: AttemptItem[] }) {
  const chartData = attempts.slice(0, 12).reverse();

  if (chartData.length === 0) {
    return (
      <div className={`${surfaceCard} h-full`}>
        <div className="text-base font-semibold text-zinc-100">Score Trend Over Time</div>
        <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-zinc-400">
          No attempts available yet to display score progress.
        </div>
      </div>
    );
  }

  const width = 760;
  const height = 260;
  const padX = 26;
  const padY = 24;
  const plotWidth = width - padX * 2;
  const plotHeight = height - padY * 2;

  const avg = chartData.reduce((acc, item) => acc + item.scorePercent, 0) / chartData.length;
  const points = chartData.map((item, index) => {
    const x = chartData.length === 1 ? width / 2 : padX + (index / (chartData.length - 1)) * plotWidth;
    const y = padY + (1 - item.scorePercent / 100) * plotHeight;
    return { x, y, item };
  });
  const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");
  const avgY = padY + (1 - avg / 100) * plotHeight;

  return (
    <div className={`${surfaceCard} h-full`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-base font-semibold text-zinc-100">Score Trend Over Time</div>
          <div className="mt-1 text-xs text-zinc-400">Last {chartData.length} attempts</div>
        </div>
        <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-xs text-sky-300">
          Average: {safePercent(avg)}%
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <svg
          role="img"
          aria-label="Score trend chart"
          viewBox={`0 0 ${width} ${height}`}
          className="h-[260px] w-[760px] min-w-full"
        >
          <rect x="0" y="0" width={width} height={height} rx="14" fill="rgba(24,24,27,0.35)" />
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = padY + (1 - tick / 100) * plotHeight;
            return (
              <g key={tick}>
                <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="rgba(255,255,255,0.08)" />
                <text x={6} y={y + 4} fontSize="10" fill="rgba(212,212,216,0.8)">
                  {tick}%
                </text>
              </g>
            );
          })}

          <line
            x1={padX}
            y1={avgY}
            x2={width - padX}
            y2={avgY}
            stroke="rgba(56,189,248,0.65)"
            strokeDasharray="6 4"
          />

          <polyline fill="none" stroke="rgba(34,197,94,0.95)" strokeWidth="3" points={polyline} />

          {points.map((point, index) => (
            <circle
              key={`${point.item.id}-${index}`}
              cx={point.x}
              cy={point.y}
              r="4.5"
              fill="rgba(34,197,94,0.95)"
              stroke="rgba(9,9,11,0.85)"
              strokeWidth="2"
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

function DashboardHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-3xl font-semibold text-zinc-50">{title}</h1>
      <p className="text-sm text-zinc-300">{subtitle}</p>
    </div>
  );
}

function DashboardFilters({
  period,
  onPeriodChange,
  testType,
  onTestTypeChange,
}: {
  period: PeriodFilter;
  onPeriodChange: (value: PeriodFilter) => void;
  testType: TestTypeFilter;
  onTestTypeChange: (value: TestTypeFilter) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1">
        <span className={labelClass}>Period</span>
        <select
          value={period}
          onChange={(event) => onPeriodChange(event.target.value as PeriodFilter)}
          className="h-10 rounded-xl border border-white/10 bg-zinc-900/80 px-3 text-sm text-zinc-100 outline-none ring-offset-0 transition focus:border-sky-400/60"
        >
          <option value="7d">7 days</option>
          <option value="30d">30 days</option>
          <option value="all">All</option>
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className={labelClass}>Test Type</span>
        <select
          value={testType}
          onChange={(event) => onTestTypeChange(event.target.value as TestTypeFilter)}
          className="h-10 rounded-xl border border-white/10 bg-zinc-900/80 px-3 text-sm text-zinc-100 outline-none ring-offset-0 transition focus:border-sky-400/60"
        >
          <option value="all">All</option>
          <option value="MPR">MPR</option>
          <option value="Measuring">Measuring</option>
          <option value="Segmentation">Segmentation</option>
        </select>
      </label>
    </div>
  );
}

function KpiCards({
  attempts,
  lastAttempt,
}: {
  attempts: AttemptItem[];
  lastAttempt: AttemptsResponse["stats"]["lastAttempt"];
}) {
  const bestScore = attempts.length > 0 ? Math.max(...attempts.map((item) => item.scorePercent)) : null;
  const avgScore =
    attempts.length > 0
      ? attempts.reduce((acc, item) => acc + item.scorePercent, 0) / Math.max(attempts.length, 1)
      : null;
  const successfulCount = attempts.filter(isSuccessfulAttempt).length;
  const successRate = attempts.length > 0 ? (successfulCount / attempts.length) * 100 : 0;

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className={surfaceCard}>
        <div className={labelClass}>Last Result</div>
        {lastAttempt ? (
          <>
            <div className="mt-2 text-3xl font-semibold text-zinc-50">{safePercent(lastAttempt.scorePercent)}%</div>
            <div className="mt-1 text-sm text-zinc-300">{lastAttempt.testTitle}</div>
            <div className="mt-1 text-xs text-zinc-500">{formatDate(lastAttempt.finishedAt)}</div>
          </>
        ) : (
          <div className="mt-2 text-sm text-zinc-400">No attempt yet</div>
        )}
      </div>

      <div className={surfaceCard}>
        <div className={labelClass}>Best Score</div>
        <div className="mt-2 text-3xl font-semibold text-zinc-50">
          {bestScore !== null ? `${safePercent(bestScore)}%` : "-"}
        </div>
        <div className="mt-1 text-xs text-zinc-500">For selected period</div>
      </div>

      <div className={surfaceCard}>
        <div className={labelClass}>Average Score</div>
        <div className="mt-2 text-3xl font-semibold text-zinc-50">
          {avgScore !== null ? `${safePercent(avgScore)}%` : "-"}
        </div>
        <div className="mt-1 text-xs text-zinc-500">From all attempts in filter</div>
      </div>

      <div className={surfaceCard}>
        <div className={labelClass}>Success Rate</div>
        <div className="mt-2 text-3xl font-semibold text-zinc-50">{safePercent(successRate)}%</div>
        <div className="mt-1 text-xs text-zinc-500">
          {successfulCount}/{attempts.length} successful attempts
        </div>
      </div>
    </div>
  );
}

function TestTypeSummaryCard({ summaries }: { summaries: TestTypeSummary[] }) {
  return (
    <div className={surfaceCard}>
      <div className="text-base font-semibold text-zinc-100">Results by Test Type</div>
      <div className="mt-4 space-y-3">
        {summaries.map((summary) => (
          <div key={summary.type} className="rounded-xl border border-white/10 bg-black/30 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm text-zinc-200">{summary.label}</div>
              <div className="text-sm font-semibold text-zinc-100">{safePercent(summary.avgScore)}%</div>
            </div>
            <div className="mt-2 h-2 rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-sky-400/80"
                style={{ width: `${Math.max(0, Math.min(summary.avgScore, 100))}%` }}
              />
            </div>
            <div className="mt-2 text-xs text-zinc-500">{summary.count} attempts</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function NextStepCard({
  weakestType,
  trend,
  attemptsCount,
}: {
  weakestType: string;
  trend: ReturnType<typeof getTrendStatus>;
  attemptsCount: number;
}) {
  const typeText = weakestType ? `Your weakest results are in ${weakestType}.` : "Data are insufficient to determine the weakest area.";
  const trendText =
    trend.status === "zlepsenie"
      ? "Continue at the current pace and add one more challenging training."
      : trend.status === "pokles"
        ? "We recommend a brief review of the theory followed by training mode."
        : "We recommend continuing steadily with training and monitoring further results.";

  const fallbackText =
    attemptsCount < 2
      ? "After completing more attempts, we will show you more accurate personalized recommendations."
      : "Review your last report and focus on questions where you scored lowest.";

  return (
    <div className={surfaceCard}>
      <div className="text-base font-semibold text-zinc-100">Recommended Next Step</div>
      <div className="mt-3 space-y-2 text-sm text-zinc-300">
        <p>{typeText}</p>
        <p>{trendText}</p>
        <p className="text-zinc-400">{fallbackText}</p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          to="/education/testing"
          className="inline-flex items-center justify-center rounded-lg bg-sky-500 px-3 py-2 text-sm font-medium text-white transition hover:bg-sky-400"
        >
          Start Testing
        </Link>
        <Link
          to="/education/testing"
          className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm font-medium text-zinc-100 transition hover:bg-white/10"
        >
          View Last Report
        </Link>
      </div>
    </div>
  );
}

function SupplementaryCards({
  attempts,
  weakestType,
}: {
  attempts: AttemptItem[];
  weakestType: string;
}) {
  const latestFive = attempts.slice(0, 5);
  const previousFive = attempts.slice(5, 10);

  const latestAvg =
    latestFive.length > 0
      ? latestFive.reduce((acc, item) => acc + item.scorePercent, 0) / latestFive.length
      : 0;
  const previousAvg =
    previousFive.length > 0
      ? previousFive.reduce((acc, item) => acc + item.scorePercent, 0) / previousFive.length
      : 0;
  const fiveDelta = latestFive.length > 0 && previousFive.length > 0 ? latestAvg - previousAvg : 0;

  const now = Date.now();
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const attemptsInWeek = attempts.filter((attempt) => getAttemptDate(attempt).getTime() >= weekAgo).length;

  return (
    <div className="grid gap-3 md:grid-cols-3">
      <div className={surfaceCard}>
        <div className={labelClass}>Last 5 Attempts</div>
        <div className="mt-2 text-2xl font-semibold text-zinc-50">{safePercent(latestAvg)}%</div>
        <div className="mt-1 text-xs text-zinc-400">
          {previousFive.length > 0
            ? `Comparison with previous series: ${fiveDelta >= 0 ? "+" : ""}${safePercent(fiveDelta)} p.p.`
            : "Insufficient data for series comparison."}
        </div>
      </div>

      <div className={surfaceCard}>
        <div className={labelClass}>Most Common Issue</div>
        <div className="mt-2 text-2xl font-semibold text-zinc-50">{weakestType || "MPR exam"}</div>
        <div className="mt-1 text-xs text-zinc-400">Weakest test type by average score.</div>
      </div>

      <div className={surfaceCard}>
        <div className={labelClass}>Activity</div>
        <div className="mt-2 text-2xl font-semibold text-zinc-50">{attemptsInWeek}</div>
        <div className="mt-1 text-xs text-zinc-400">
          Attempts in 7 days · last activity {attempts[0] ? formatDate(attempts[0].finishedAt) : "-"}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ isPass }: { isPass: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${
        isPass
          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
          : "border-red-500/30 bg-red-500/15 text-red-300"
      }`}
    >
      {isPass ? "PASS" : "FAIL"}
    </span>
  );
}

function RecentAttemptsTable({
  attempts,
  role,
}: {
  attempts: AttemptItem[];
  role: "STUDENT" | "PROFESSOR";
}) {
  const [search, setSearch] = useState("");
  const [tableTypeFilter, setTableTypeFilter] = useState<TestTypeFilter>("all");
  const [showAll, setShowAll] = useState(false);

  const tableFiltered = useMemo(() => {
    return attempts.filter((attempt) => {
      const inType = tableTypeFilter === "all" ? true : classifyTestType(attempt) === tableTypeFilter;
      const text = `${attempt.test.title} ${attempt.test.slug} ${attempt.user?.fullName ?? ""} ${attempt.user?.email ?? ""}`.toLowerCase();
      const inSearch = text.includes(search.toLowerCase().trim());
      return inType && inSearch;
    });
  }, [attempts, search, tableTypeFilter]);

  const visibleAttempts = showAll ? tableFiltered : tableFiltered.slice(0, 10);

  return (
    <div className={surfaceCard}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="text-base font-semibold text-zinc-100">Recent Attempts</div>
          <div className="mt-1 text-xs text-zinc-400">Showing latest results with quick filter.</div>
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search test or student"
            className="h-10 rounded-xl border border-white/10 bg-zinc-900/80 px-3 text-sm text-zinc-100 outline-none transition focus:border-sky-400/60"
          />
          <select
            value={tableTypeFilter}
            onChange={(event) => setTableTypeFilter(event.target.value as TestTypeFilter)}
            className="h-10 rounded-xl border border-white/10 bg-zinc-900/80 px-3 text-sm text-zinc-100 outline-none transition focus:border-sky-400/60"
          >
            <option value="all">All</option>
            <option value="MPR">MPR</option>
            <option value="Measuring">Measuring</option>
            <option value="Segmentation">Segmentation</option>
          </select>
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="h-10 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 text-sm font-medium text-sky-300 transition hover:bg-sky-500/20"
          >
            {showAll ? "Show Less" : "Show All"}
          </button>
        </div>
      </div>

      {tableFiltered.length === 0 ? (
        <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-4 text-sm text-zinc-400">
          No attempts match the selected filter.
        </div>
      ) : (
        <>
          <div className="mt-4 hidden overflow-x-auto lg:block">
            <table className="min-w-full text-left text-sm">
              <thead className="text-zinc-400">
                <tr>
                  {role === "PROFESSOR" ? <th className="py-2 pr-3">Student</th> : null}
                  <th className="py-2 pr-3">Test</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Result</th>
                  <th className="py-2 pr-3">Completed</th>
                  <th className="py-2 pr-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleAttempts.map((attempt) => {
                  const isPass = isSuccessfulAttempt(attempt);
                  return (
                    <tr key={attempt.id} className="border-t border-white/10 text-zinc-200">
                      {role === "PROFESSOR" ? (
                        <td className="py-2 pr-3">{attempt.user?.fullName ?? attempt.user?.email ?? "-"}</td>
                      ) : null}
                      <td className="py-2 pr-3">{attempt.test.title}</td>
                      <td className="py-2 pr-3">{safePercent(attempt.scorePercent)}%</td>
                      <td className="py-2 pr-3">
                        <StatusBadge isPass={isPass} />
                      </td>
                      <td className="py-2 pr-3">{formatDate(attempt.finishedAt)}</td>
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-zinc-100 transition hover:bg-white/10"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid gap-2 lg:hidden">
            {visibleAttempts.map((attempt) => {
              const isPass = isSuccessfulAttempt(attempt);
              return (
                <div key={attempt.id} className="rounded-xl border border-white/10 bg-black/30 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-zinc-100">{attempt.test.title}</div>
                      {role === "PROFESSOR" ? (
                        <div className="mt-0.5 text-xs text-zinc-400">
                          {attempt.user?.fullName ?? attempt.user?.email ?? "-"}
                        </div>
                      ) : null}
                    </div>
                    <StatusBadge isPass={isPass} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-zinc-400">
                    <span>Score: {safePercent(attempt.scorePercent)}%</span>
                    <span>{formatDate(attempt.finishedAt)}</span>
                  </div>
                  <button
                    type="button"
                    className="mt-3 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-100"
                  >
                    View Report
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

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
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("30d");
  const [testTypeFilter, setTestTypeFilter] = useState<TestTypeFilter>("all");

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
        setError(err instanceof Error ? err.message : "Failed to load dashboard");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void run();

    return () => controller.abort();
  }, [token, role]);

  const dashboardTitle = role === "PROFESSOR" ? "Professor Dashboard" : "Student Dashboard";
  const tableRole: "STUDENT" | "PROFESSOR" = role === "PROFESSOR" ? "PROFESSOR" : "STUDENT";
  const dashboardSubtitle =
    role === "PROFESSOR"
      ? "Overview of results, progress and recommended next steps"
      : "Overview of your results, progress and recommended next steps";

  const sortedAttempts = useMemo(() => sortAttemptsDesc(data?.attempts ?? []), [data?.attempts]);

  const periodFilteredAttempts = useMemo(() => {
    if (periodFilter === "all") return sortedAttempts;

    const now = Date.now();
    const days = periodFilter === "7d" ? 7 : 30;
    const from = now - days * 24 * 60 * 60 * 1000;
    return sortedAttempts.filter((attempt) => getAttemptDate(attempt).getTime() >= from);
  }, [periodFilter, sortedAttempts]);

  const filteredAttempts = useMemo(() => {
    if (testTypeFilter === "all") return periodFilteredAttempts;
    return periodFilteredAttempts.filter((attempt) => classifyTestType(attempt) === testTypeFilter);
  }, [periodFilteredAttempts, testTypeFilter]);

  const testTypeSummary = useMemo<TestTypeSummary[]>(() => {
    const map: Record<Exclude<TestTypeFilter, "all">, AttemptItem[]> = {
      MPR: [],
      Measuring: [],
      Segmentation: [],
    };

    periodFilteredAttempts.forEach((attempt) => {
      const type = classifyTestType(attempt);
      map[type].push(attempt);
    });

    const base: Array<Omit<TestTypeSummary, "avgScore">> = [
      { type: "MPR", label: "MPR exam", attempts: map.MPR, count: map.MPR.length },
      {
        type: "Measuring",
        label: "Measuring exam",
        attempts: map.Measuring,
        count: map.Measuring.length,
      },
      {
        type: "Segmentation",
        label: "Segmentation exam",
        attempts: map.Segmentation,
        count: map.Segmentation.length,
      },
    ];

    return base.map((item) => ({
      ...item,
      avgScore:
        item.attempts.length > 0
          ? item.attempts.reduce((acc, attempt) => acc + attempt.scorePercent, 0) / item.attempts.length
          : 0,
    }));
  }, [periodFilteredAttempts]);

  const weakestType = useMemo(() => {
    const withData = testTypeSummary.filter((item) => item.count > 0);
    if (withData.length === 0) return "MPR exam";
    const weakest = withData.reduce((min, current) => (current.avgScore < min.avgScore ? current : min));
    return weakest.label;
  }, [testTypeSummary]);

  const trend = useMemo(() => getTrendStatus(filteredAttempts), [filteredAttempts]);

  return (
    <div className={`${card} h-full min-h-0 overflow-hidden`}>
      <div className="h-full min-h-0 overflow-auto p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <DashboardHeader title={dashboardTitle} subtitle={dashboardSubtitle} />
          <div className="w-full xl:max-w-[460px]">
            <DashboardFilters
              period={periodFilter}
              onPeriodChange={setPeriodFilter}
              testType={testTypeFilter}
              onTestTypeChange={setTestTypeFilter}
            />
          </div>
        </div>

        {isLoading ? <div className="mt-4 text-sm text-zinc-300">Loading results...</div> : null}
        {error ? (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        ) : null}

        {!isLoading && !error && data ? (
          <>
            <div className="mt-5">
              <KpiCards attempts={filteredAttempts} lastAttempt={data.stats.lastAttempt} />
            </div>

            <div className="mt-6 grid gap-4 xl:grid-cols-[2fr_1fr]">
              <div>
                <ScoreTrendChart attempts={filteredAttempts} />
                <div
                  className={`mt-3 rounded-xl border p-3 text-sm ${
                    trend.status === "zlepsenie"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : trend.status === "pokles"
                        ? "border-red-500/30 bg-red-500/10 text-red-200"
                        : "border-white/10 bg-black/20 text-zinc-300"
                  }`}
                >
                  {trend.message}
                </div>
              </div>

              <div className="grid gap-4">
                <TestTypeSummaryCard summaries={testTypeSummary} />
                <NextStepCard weakestType={weakestType} trend={trend} attemptsCount={filteredAttempts.length} />
              </div>
            </div>

            <div className="mt-6">
              <SupplementaryCards attempts={filteredAttempts} weakestType={weakestType} />
            </div>

            <div className="mt-6">
              <RecentAttemptsTable attempts={sortedAttempts} role={tableRole} />
            </div>
          </>
        ) : null}

        {!isLoading && !error && data && data.attempts.length === 0 ? (
          <div className="mt-5 rounded-xl border border-white/10 bg-black/20 p-5 text-sm text-zinc-300">
            You have no results yet. Start your first training and the dashboard will show your progress.
          </div>
        ) : null}
      </div>
    </div>
  );
}
