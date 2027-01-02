import type { ComponentProps, CSSProperties } from "react";
import { Check } from "lucide-react";
import { Button } from "@/shared/ui/button";

/** Long enough to see the check mark, short enough not to wait for it. */
export const showCheck = () => new Promise<void>((resolve) => setTimeout(resolve, 400));

type Props = ComponentProps<typeof Button> & {
  /** How much has really arrived, from 0 to 1. Never a guess: it moves only when the server has answered. */
  sent: number;
};

/** A button that fills as each step arrives and ends with a check mark. */
export function SendButton({ sent, loading, className, children, ...props }: Props) {
  const all = sent === 1;
  return (
    <Button {...props} loading={loading && !all} disabled={props.disabled || loading} {...(all ? { focusableWhenDisabled: true } : {})} className={`member-button member-send ${className ?? ""}`} style={{ "--member-sent": sent } as CSSProperties}>
      {all ? <Check aria-hidden="true" /> : null}
      {children}
    </Button>
  );
}
