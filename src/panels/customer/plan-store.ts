"use client";

import type { SavedPlan } from "@/modules/customer-portal/visit-plan";

const PLAN_KEY = "afhomes_visit_plan";

// Private browsing can refuse storage; the planner must still work.
export function loadPlan(): string | null {
  try {
    return window.localStorage.getItem(PLAN_KEY);
  } catch {
    return null;
  }
}

export function savePlan(plan: SavedPlan) {
  try {
    window.localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  } catch {
    // Not kept; the member chooses again next time.
  }
}

export function clearPlan() {
  try {
    window.localStorage.removeItem(PLAN_KEY);
  } catch {
    // Nothing was kept.
  }
}
