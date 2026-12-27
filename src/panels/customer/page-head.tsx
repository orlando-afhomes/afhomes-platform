import type { ReactNode } from "react";

/** The deep green top of an inside page: its title and the one thing that matters most. */
export function PageHead({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <section className="member-head">
      <div className="member-head__words">
        <h1>{title}</h1>
        {lead ? <p>{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}
