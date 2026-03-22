import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { btnClass, cardClass, fieldClass } from "../styles/commonClasses";

const card = "mx-auto mt-12 w-full max-w-md p-6 " + cardClass;
const field = "w-full " + fieldClass;
const btn = "w-full justify-center " + btnClass;

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, isLoading, error, isAuthenticated, role } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  if (isAuthenticated && role === "PROFESSOR") {
    return <Navigate to="/education/testing/measuring?author=1" replace />;
  }

  if (isAuthenticated && role === "STUDENT") {
    return <Navigate to="/user" replace />;
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    try {
      await login(email.trim(), password);
      navigate("/", { replace: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Prihlásenie zlyhalo");
    }
  };

  return (
    <div className={card}>
      <h1 className="text-xl font-semibold text-zinc-100">Prihlásenie</h1>
      <p className="mt-2 text-sm text-zinc-400">Použi konto študenta alebo profesora.</p>

      <form className="mt-5 grid gap-3" onSubmit={onSubmit}>
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-300">E-mail</span>
          <input
            className={field}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </label>

        <label className="grid gap-1 text-sm">
          <span className="text-zinc-300">Heslo</span>
          <input
            className={field}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>

        {(formError || error) && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            {formError ?? error}
          </div>
        )}

        <button className={btn} type="submit" disabled={isLoading}>
          {isLoading ? "Prihlasujem..." : "Prihlásiť"}
        </button>
      </form>
    </div>
  );
}
