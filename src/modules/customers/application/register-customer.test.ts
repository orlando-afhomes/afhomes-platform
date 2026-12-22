import { describe, expect, it, vi } from "vitest";
import type { Customer, CustomerDraftInput } from "@/modules/customers/types";
import type { ContractRepository } from "@/data/contracts/contract-repository";
import type { PaymentRepository } from "@/data/contracts/payment-repository";
import { registerCustomer } from "./register-customer";

const image = { dataUrl: "data:image/png;base64,AAAA", fileName: "id.png" };
const customer = {
  displayName: "Test Customer",
  firstName: "Test",
  lastName: "Customer",
  governmentIdImage: image,
  supplementaryHolder: { firstName: "Extra", lastName: "Holder", governmentIdImage: image },
} as unknown as CustomerDraftInput;

function repositories() {
  const draft = { id: "customer-1" } as Customer;
  const createDraft = vi.fn(async (input: CustomerDraftInput) => { void input; return draft; });
  const updateDraft = vi.fn(async (id: string, input: CustomerDraftInput) => { void id; void input; return draft; });
  const submit = vi.fn(async (id: string, input: CustomerDraftInput) => { void id; void input; return draft; });
  return {
    customers: { createDraft, updateDraft, submit },
    contracts: { prepare: vi.fn() as unknown as ContractRepository["prepare"], submit: vi.fn() as unknown as ContractRepository["submit"] },
    payments: { submit: vi.fn() as unknown as PaymentRepository["submit"] },
  };
}

describe("registerCustomer", () => {
  it("keeps ID images on the draft save but strips them before submit so they are uploaded once", async () => {
    const repos = repositories();
    const outcome = await registerCustomer(repos, { customer });

    expect(outcome).toEqual({ status: "customer-submitted", customerId: "customer-1" });
    expect(repos.customers.createDraft).toHaveBeenCalledWith(customer);
    expect(repos.customers.submit).toHaveBeenCalledOnce();
    const submitted = repos.customers.submit.mock.calls[0][1];
    expect(submitted).toMatchObject({ firstName: "Test", lastName: "Customer", displayName: "Test Customer" });
    expect(submitted.governmentIdImage).toBeUndefined();
    expect(submitted.supplementaryHolder?.governmentIdImage).toBeUndefined();
    expect(submitted.supplementaryHolder).toMatchObject({ firstName: "Extra", lastName: "Holder" });
  });

  it("strips ID images before submit on an existing draft after updateDraft saved them", async () => {
    const repos = repositories();
    const outcome = await registerCustomer(repos, { customer, draftId: "customer-1" });

    expect(outcome).toEqual({ status: "customer-submitted", customerId: "customer-1" });
    expect(repos.customers.updateDraft).toHaveBeenCalledWith("customer-1", customer);
    expect(repos.customers.submit.mock.calls[0][1].governmentIdImage).toBeUndefined();
  });
});
