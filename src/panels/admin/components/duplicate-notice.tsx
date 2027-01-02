"use client";

import Link from "next/link";
import { useDuplicates } from "@/data/business-queries";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { humanize } from "@/shared/lib/humanize";

/** Shown to the office while an application waits for approval. It only warns. */
export function DuplicateNotice({ customerId }: { customerId: string }) {
  const { data } = useDuplicates(customerId, true);
  if (!data?.items.length) return null;
  return (
    <InfoNote tone="warning" title="Possible Duplicate Customer">
      These customers have some of the same details. Open and compare them before you continue.
      <ul className="tw:mt-2 tw:grid tw:gap-1">
        {data.items.map((item) => (
          <li key={item.id}>
            <Link href={`/admin/customers/${item.id}`} target="_blank" className="tw:font-semibold tw:underline">{item.displayName}</Link>
            {" "}({[item.customerNumber, humanize(item.status)].filter(Boolean).join(", ")}): {item.reasons.join(", ")}
          </li>
        ))}
        {data.more ? <li>{data.more} more</li> : null}
      </ul>
    </InfoNote>
  );
}
