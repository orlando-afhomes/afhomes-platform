import type { MockAsyncOptions } from "@/data/contracts/async-options";
import type { BookingAction, BookingMember, BookingMemberPlan, BookingSetupAction, StaffBookings } from "@/modules/booking/types";

/** Room stays, restaurant tables, the waiting list and their setup (docs/implementation/member-portal, stage 3). */
export interface BookingRepository {
  list(options?: MockAsyncOptions): Promise<StaffBookings>;
  members(options?: MockAsyncOptions): Promise<BookingMember[]>;
  memberPlan(membershipId: string, options?: MockAsyncOptions): Promise<BookingMemberPlan>;
  act(action: BookingAction): Promise<void>;
  changeSetup(action: BookingSetupAction): Promise<void>;
}
