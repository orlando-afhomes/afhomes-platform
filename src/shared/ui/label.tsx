"use client"

import * as React from "react"
import { cn } from "@/shared/lib/utils"
import { labelCase } from "@/shared/lib/label-case"

/** Every visible label starts each word with a capital letter (owner instruction, 2026-12-14). */
function Label({ className, children, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "tw:flex tw:items-center tw:gap-2 tw:text-sm tw:leading-none tw:font-medium tw:select-none tw:group-data-[disabled=true]:pointer-events-none tw:group-data-[disabled=true]:opacity-50 tw:peer-disabled:cursor-not-allowed tw:peer-disabled:opacity-50",
        className
      )}
      {...props}
    >
      {typeof children === "string" ? labelCase(children) : children}
    </label>
  )
}

export { Label }
