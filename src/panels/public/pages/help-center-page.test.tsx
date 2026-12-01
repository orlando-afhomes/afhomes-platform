import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { HelpCenterPage } from "./help-center-page";

const FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSexample/viewform";

afterEach(cleanup);

describe("Help Center", () => {
  it("makes Submit a Ticket the main action and opens the configured Google Form in a new tab", () => {
    render(<HelpCenterPage formUrl={FORM_URL} />);

    expect(screen.getByRole("heading", { level: 1, name: "How can we help?" })).toBeInTheDocument();
    const submit = screen.getByRole("link", { name: /Submit a Ticket/ });
    expect(submit).toHaveAttribute("href", FORM_URL);
    expect(submit).toHaveAttribute("target", "_blank");
    expect(submit.getAttribute("rel")).toContain("noopener");
    expect(submit.getAttribute("rel")).toContain("noreferrer");
    expect(screen.queryByRole("link", { name: /Contact AFhomes/ })).toBeNull();
  });

  it("links the existing FAQ and explains that the form is for website or Staff Panel help", () => {
    render(<HelpCenterPage formUrl={FORM_URL} />);

    expect(screen.getByRole("link", { name: /Browse the FAQ/ })).toHaveAttribute("href", "/faq");
    expect(screen.getByText(/AFHomes website or Staff Panel/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords, customer details, ID numbers, or payment information/i)).toBeInTheDocument();
  });

  it("links the Privacy Policy and states how long tickets are kept", () => {
    render(<HelpCenterPage formUrl={FORM_URL} />);

    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByText(/one year after the last reply/i)).toBeInTheDocument();
  });

  it("shows the official contact link instead of Submit a Ticket when the form link is missing", () => {
    render(<HelpCenterPage />);

    expect(screen.queryByRole("link", { name: /Submit a Ticket/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Contact AFhomes" })).toHaveAttribute("href", "/contact");
    expect(screen.getByRole("link", { name: /Browse the FAQ/ })).toHaveAttribute("href", "/faq");
  });

  it("treats an invalid form link as missing", () => {
    render(<HelpCenterPage formUrl="https://example.com/forms/not-google" />);

    expect(screen.queryByRole("link", { name: /Submit a Ticket/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Contact AFhomes" })).toHaveAttribute("href", "/contact");
  });
});
