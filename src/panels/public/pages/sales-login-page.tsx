"use client";

import Link from "next/link";
import { UserPlus } from "lucide-react";
import { LoginForm } from "@/panels/public/login/login-form";
import { LoginShell } from "@/panels/public/login/login-shell";

export function SalesLoginPage() {
  return (
    <LoginShell year={new Date().getFullYear()}>
      <LoginForm
        portals={[{ value: "sales", label: "Sales" }]}
        defaultPortal="sales"
        description="Sign in to sales network."
        switchTo={{ href: "/login", label: "Admin / staff login" }}
        extraLinks={
          <Link href="/register/ost" className="login-form__switch">
            <UserPlus className="tw:size-4" aria-hidden="true" />
            Register as Outsourced Seller (OST)
          </Link>
        }
      />
    </LoginShell>
  );
}
