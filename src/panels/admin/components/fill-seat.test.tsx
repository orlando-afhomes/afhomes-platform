import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { manilaToday } from "@/modules/accreditation/dates";
import type { OrgMember } from "@/modules/organization/types";
import type { SeatVacancy } from "@/modules/sales-network/vacancy";
import { json, renderWithApi } from "@/test/api-harness";
import { FillSeatAction } from "./fill-seat";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const person = (id: string, designation: string, status = "active") => ({ id, displayName: `Person ${id}`, designation, status }) as unknown as OrgMember;
const seat = person("seat", "SM", "inactive");
const members = [seat, person("new", "SM"), person("gone", "SM", "inactive"), person("ost", "OST")];
const vacancy = { id: "vac-1", seatMemberId: "seat", holderEndDate: "2026-12-19", startDate: "2026-12-20", filledOn: null, filledMethod: null, filledByMemberId: null, recordedBy: "admin", recordedAt: "2026-12-20T00:00:00.000Z" } satisfies SeatVacancy;

it("records who took over a vacant seat", async () => {
  const sent: unknown[] = [];
  renderWithApi(<FillSeatAction vacancy={vacancy} seat={seat} members={members} />, "dev-admin", (url, init) => {
    if (init?.method !== "POST") return undefined;
    sent.push([url.pathname, JSON.parse(String(init.body))]);
    return json({ vacancy: { ...vacancy, filledOn: manilaToday() } });
  });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Fill Seat" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Fill Vacant Seat" }));
  await user.click(dialog.getByRole("button", { name: "Fill Seat" }));
  expect(await dialog.findByText("Choose the person who takes over this seat.")).toBeInTheDocument();
  await user.click(dialog.getByRole("combobox", { name: /New Leader/ }));
  expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Person new"]);
  await user.click(screen.getByRole("option", { name: "Person new" }));
  await user.click(dialog.getByRole("button", { name: "Fill Seat" }));
  await waitFor(() => expect(sent).toEqual([["/api/v1/seat-vacancies/vac-1/fill", { method: "promotion", filledOn: manilaToday(), newHolderMemberId: "new" }]]));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("shows nothing to a team leader or for a seat that is not vacant", async () => {
  renderWithApi(<><p>Ready</p><FillSeatAction vacancy={vacancy} seat={seat} members={members} /></>, "dev-svd-a");
  await screen.findByText("Ready");
  expect(screen.queryByRole("button", { name: "Fill Seat" })).toBeNull();
  cleanup();
  renderWithApi(<><p>Ready</p><FillSeatAction vacancy={null} seat={seat} members={members} /></>, "dev-admin");
  await screen.findByText("Ready");
  expect(screen.queryByRole("button", { name: "Fill Seat" })).toBeNull();
});
