import { redirect } from "next/navigation";

/** Any other address here goes back to the one page the second cardholder has. */
export default function Page() {
  redirect("/customer/family");
}
