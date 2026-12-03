import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactElement, type ReactNode } from "react";
import { ABOUT } from "@/modules/public-site/content/about";
import { seedExperiences } from "@/modules/experiences/sample-seed";
import { BLOG_PAGE, BLOG_POSTS, BLOG_POST_PAGE } from "@/modules/public-site/content/blog";
import { COMPLIANCE_DOCUMENT_IMAGES, COMPLIANCE_PAGE } from "@/modules/public-site/content/compliance";
import { FAQ_PAGE } from "@/modules/public-site/content/faq";
import { EXPERIENCE_CARDS, HOTEL, KEY_OFFERINGS, RESORT, RESORT_AMENITIES, RESTAURANT, ROOMS } from "@/modules/public-site/content/experiences";
import { FOOTER_COLUMNS, MAIN_NAV, EXPERIENCE_LINKS, ACTION_LINKS, LEGAL_LINKS, OFFICES } from "@/modules/public-site/content/site";
import { VIP_PAGE, VIP_TIERS } from "@/modules/public-site/content/vip";
import { PublicFooter } from "./components/public-footer";
import { PublicHeader } from "./components/public-header";
import { ExperienceCardList } from "./experience/experience-card-list";
import { PrivacyPage } from "./pages/privacy-page";
import { PublicHomePage } from "./pages/public-home-page";

const navState = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => navState.pathname }));

function SiteProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function renderSite(ui: ReactElement) {
  return render(ui, { wrapper: SiteProviders });
}

beforeEach(() => {
  navState.pathname = "/";
});

const APP_ROOTS = ["src/app", "src/app/(public)", "src/app/(verify)", "src/app/(correction)"];
const routeExists = (href: string) =>
  APP_ROOTS.some((root) => existsSync(join(process.cwd(), root, href.split("#")[0].slice(1), "page.tsx")));
const publicFile = (src: string) => existsSync(join(process.cwd(), "public", src));

it.each([
  ["Grand opening November 2026", "Opening date to be announced"],
  ["Grand opening: November 2026", "Opening date to be announced"],
  ["Opening in stages", "Opening in stages"],
])("shows the correct public hotel label for a saved status of %s", (savedStatus, expectedStatus) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const experiences = seedExperiences().map((experience) =>
    experience.slug === "smart-wellness-hotel" ? { ...experience, status: savedStatus } : experience,
  );
  queryClient.setQueryData(["public-experiences"], experiences);

  const { container, unmount } = render(
    <QueryClientProvider client={queryClient}>
      <ExperienceCardList />
    </QueryClientProvider>,
  );

  const view = within(container);
  const hotel = view.getByRole("link", { name: /Smart Wellness Hotel/ });
  expect(hotel).toHaveTextContent(expectedStatus);
  expect(view.getByText("Now open")).toBeInTheDocument();
  unmount();
});

describe("public sign-in and verification links", () => {
  it("shows Join VIP in the header and Verify Accreditation on the home page", () => {
    renderSite(
      <>
        <PublicHeader />
        <PublicHomePage />
      </>,
    );
    // The header and the Home hero both offer Join VIP; both go to the card comparison.
    for (const link of screen.getAllByRole("link", { name: "Join VIP" })) expect(link).toHaveAttribute("href", "/vip-privilege#cards");
    expect(screen.getByRole("link", { name: "Verify now" })).toHaveAttribute("href", "/verify");
  });

  it("keeps Verify Accreditation in the header Explore menu", async () => {
    const user = userEvent.setup();
    const { container } = render(<PublicHeader />);
    await user.click(container.querySelector(".site-header__dropdown-button--explore") as HTMLElement);
    expect(await screen.findByRole("link", { name: /Verify Accreditation/ })).toHaveAttribute("href", "/verify");
  });

  it("links the Help Center from Explore and from the footer", async () => {
    const user = userEvent.setup();
    const header = render(<PublicHeader />);
    await user.click(header.container.querySelector(".site-header__dropdown-button--explore") as HTMLElement);
    const helpLinks = await screen.findAllByRole("link", { name: /Help Center/ });
    expect(helpLinks.length).toBeGreaterThan(0);
    for (const link of helpLinks) expect(link).toHaveAttribute("href", "/help");
    header.unmount();

    const footer = render(<PublicFooter />);
    expect(footer.container.querySelector('.site-footer a[href="/help"]')).toHaveTextContent("Help Center");
    expect(routeExists("/help")).toBe(true);
  });

  it("limits the footer staff-only note to the Staff Login and Sales Sign-In links", () => {
    const { container } = render(<PublicFooter />);
    const note = container.querySelector(".site-footer__access-note");
    expect(note?.textContent).toContain("Staff Login and Sales Sign-In");
    const links = [...container.querySelectorAll(".site-footer__access-nav > a")].map((link) => link.textContent);
    expect(links).toEqual(["Verify Accreditation", "Staff Login", "Sales Sign-In"]);
    expect(note?.previousElementSibling?.textContent).toBe("Sales Sign-In");
  });

  it("publishes the privacy policy with the retention schedule and links it from the footer", () => {
    const { container, unmount } = render(<PublicFooter />);
    expect(container.querySelector('.site-footer__legal-links a[href="/privacy"]')).toHaveTextContent("Privacy Policy");
    expect(routeExists("/privacy")).toBe(true);
    unmount();
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Records retention schedule" })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Audit log\s+10 years/ })).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Support tickets\s+1 year\s+Date of the last reply/ })).toBeInTheDocument();
    expect(screen.getByText(/Support tickets: the reply email/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Contact our Data Protection Officer" })).toBeInTheDocument();
  });

  it("keeps the public header to five top-level navigation entries", () => {
    const { container } = render(<PublicHeader />);
    expect(container.querySelectorAll(".site-header__nav > *")).toHaveLength(5);
  });

  it("marks only the current page in the header nav", () => {
    navState.pathname = "/vip-privilege";
    const { container } = render(<PublicHeader />);
    expect(container.querySelector('.site-header__nav a[href="/"]')).not.toHaveAttribute("aria-current");
    expect(container.querySelector('.site-header__nav a[href="/vip-privilege"]')).toHaveAttribute("aria-current", "page");
    expect(container.querySelector(".site-header__dropdown-button--explore")).not.toHaveAttribute("aria-current");
  });

  it("marks the Explore group when one of its pages is current", () => {
    navState.pathname = "/blog/a-post";
    const { container } = render(<PublicHeader />);
    expect(container.querySelector(".site-header__dropdown-button--explore")).toHaveAttribute("aria-current", "true");
    expect(container.querySelector('.site-header__nav a[href="/"]')).not.toHaveAttribute("aria-current");
  });

  it("keeps Contact as a top-level link, outside the Explore dropdown", () => {
    const { container } = render(<PublicHeader />);
    const contact = container.querySelector('.site-header__nav a[href="/contact"]');
    expect(contact).not.toBeNull();
    expect(contact?.closest(".site-header__panel")).toBeNull();
  });

  it("uses the AFHomes Group brand and the Explore menu label", () => {
    const { container } = render(<PublicHeader />);
    expect(container.querySelector(".site-header__brand")).toHaveAttribute("aria-label", "AFHomes Group of Companies home");
    const navText = container.querySelector(".site-header__nav")?.textContent ?? "";
    expect(navText).toContain("Explore");
    expect(navText).not.toContain("More");
  });

  it("links Sales Sign-In from the footer Access column", () => {
    const { container } = renderSite(
      <>
        <PublicHeader />
        <PublicHomePage />
        <PublicFooter />
      </>,
    );
    const sales = screen.getAllByRole("link", { name: /Sales Sign-In/ });
    expect(sales.length).toBeGreaterThan(0);
    for (const link of sales) expect(link).toHaveAttribute("href", "/login/sales");
    expect(container.querySelector('.site-footer a[href="/login/sales"]')).not.toBeNull();
    expect(routeExists("/login/sales")).toBe(true);
  });

  it("puts Staff Login and Sales Sign-In behind the mobile menu Access button", async () => {
    const user = userEvent.setup();
    const { container } = render(<PublicHeader />);
    await user.click(within(container).getByRole("button", { name: "Open menu" }));
    const dialog = await screen.findByRole("dialog", { name: "AFHomes Group of Companies menu" });
    const toggle = within(dialog).getByRole("button", { name: /Access/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(dialog).queryByRole("link", { name: "Staff Login" })).not.toBeInTheDocument();

    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(dialog).getByRole("link", { name: "Staff Login" })).toHaveAttribute("href", "/login");
    expect(within(dialog).getByRole("link", { name: "Sales Sign-In" })).toHaveAttribute("href", "/login/sales");
  });

  it("keeps the footer Access links behind a collapsed toggle", async () => {
    const user = userEvent.setup();
    const { container } = render(<PublicFooter />);
    const access = container.querySelector(".site-footer__access");
    expect(access).not.toBeNull();
    const toggle = within(access as HTMLElement).getByRole("button", { name: /Access/ });
    const panel = access?.querySelector(".site-footer__access-panel");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("data-open", "false");
    expect(access?.querySelector('a[href="/login/sales"]')).not.toBeNull();

    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).toHaveAttribute("data-open", "true");
    expect(within(access as HTMLElement).getByRole("link", { name: "Staff Login" })).toHaveAttribute("href", "/login");
  });

  it("points only at routes that exist under src/app", () => {
    renderSite(
      <>
        <PublicHeader />
        <PublicFooter />
        <PublicHomePage />
      </>,
    );
    for (const link of screen.getAllByRole("link")) {
      const href = link.getAttribute("href")!;
      if (!href.startsWith("/")) continue;
      expect(routeExists(href.split("#")[0] || "/"), href).toBe(true);
    }
  });

  it("keeps every menu and footer target on an existing route", () => {
    const footerLinks = FOOTER_COLUMNS.flatMap((column) => column.links);
    for (const link of [...MAIN_NAV, ...EXPERIENCE_LINKS, ...ACTION_LINKS, ...LEGAL_LINKS, ...footerLinks]) expect(routeExists(link.href), link.href).toBe(true);
    for (const post of BLOG_POSTS) expect(routeExists("/blog"), post.slug).toBe(true);
  });
});

describe("public site pictures", () => {
  it("only references pictures that exist under public/", () => {
    const sources = [
      ABOUT.hero.src, ABOUT.story.image.src, ...ABOUT.experiences.cards.map((card) => card.image.src), ABOUT.featured.image.src, ABOUT.transparency.image.src, ...ABOUT.awaits.items.map((item) => item.image.src), ABOUT.logo.image.src, ABOUT.closing.image.src, ...ABOUT.registrations.map((item) => item.image.src),
      RESORT.masterplan.src, HOTEL.hero.src, HOTEL.apnea.image.src, ...HOTEL.gallery.map((item) => item.src), ...HOTEL.lounge.items.map((item) => item.image.src),
      RESTAURANT.hero.src, ...EXPERIENCE_CARDS.map((card) => card.image.src), ...KEY_OFFERINGS.map((item) => item.image!.src),
      ...RESORT_AMENITIES.map((item) => item.src), ...ROOMS.flatMap((room) => [...room.photos.map((photo) => photo.src), ...(room.floorPlan ? [room.floorPlan.src] : [])]), ...OFFICES.map((office) => office.map.image.src),
      ...COMPLIANCE_DOCUMENT_IMAGES.map((item) => item.src), COMPLIANCE_PAGE.hero.image.src, COMPLIANCE_PAGE.closing.image.src, FAQ_PAGE.hero.image.src, FAQ_PAGE.closing.image.src, BLOG_PAGE.hero.image.src, BLOG_POST_PAGE.highlightsImage.src, BLOG_POST_PAGE.closing.image.src, BLOG_POST_PAGE.cta.image.src, ...VIP_TIERS.map((tier) => tier.image), VIP_PAGE.hero.image.src, VIP_PAGE.benefits.image.src, VIP_PAGE.closing.image.src, ...BLOG_POSTS.map((post) => post.cover.src),
    ];
    expect(sources.length).toBeGreaterThan(50);
    for (const src of sources) expect(publicFile(src), src).toBe(true);
  });

  it("carries over all nine blog posts with unique slugs", () => {
    expect(BLOG_POSTS).toHaveLength(9);
    expect(new Set(BLOG_POSTS.map((post) => post.slug)).size).toBe(9);
  });
});
