import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

describe("Airbrb public routes", () => {
  it("renders the landing route with guest navigation", () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Available Listings" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Logout" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/search by title or city/i)).toBeVisible();
  });

  it("navigates from the landing page to the login form", () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /login$/i }));
    expect(screen.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(screen.getByLabelText(/email address/i)).toBeVisible();
  });

  it("renders the confirmation field on the direct registration route", () => {
    render(<MemoryRouter initialEntries={["/register"]}><App /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Register" })).toBeVisible();
    expect(screen.getByLabelText(/confirm password/i)).toBeVisible();
  });
});
