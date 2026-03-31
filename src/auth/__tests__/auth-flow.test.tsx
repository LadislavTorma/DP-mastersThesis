import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AuthProvider } from "../AuthContext";
import { RoleHomeRedirect } from "../RouteGuards";
import LoginPage from "../../pages/LoginPage";

function renderAuthApp(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<RoleHomeRedirect />} />
          <Route path="/user" element={<div>StudentHome</div>} />
          <Route path="/education/testing/measuring" element={<div>ProfessorHome</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("auth flow and role redirects", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("logs in student and redirects to student dashboard", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          accessToken: "student-token",
          user: {
            id: "u1",
            email: "student@example.com",
            fullName: "Student",
            role: "STUDENT",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: "u1",
            email: "student@example.com",
            fullName: "Student",
            role: "STUDENT",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    renderAuthApp("/login");

    await userEvent.type(screen.getByLabelText("E-mail"), "student@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByText("StudentHome")).toBeInTheDocument();
    });

    expect(localStorage.getItem("dp_auth_token")).toBe("student-token");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/auth/login",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("loads professor from /me and redirects to professor mode", async () => {
    localStorage.setItem("dp_auth_token", "prof-token");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: "p1",
            email: "prof@example.com",
            fullName: "Professor",
            role: "PROFESSOR",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    renderAuthApp("/");

    await waitFor(() => {
      expect(screen.getByText("ProfessorHome")).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/me",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer prof-token" }),
      })
    );
  });
});
