"use client";

import { useQuery } from "@tanstack/react-query";
import { useRepositories } from "@/data/queries";
import { PUBLIC_VIP_PRODUCTS } from "@/data/public-content";

/** Published Experiences come from the server; the catalog snapshot stays local. */
export function usePublicExperiences() {
  const { experiences } = useRepositories();
  return useQuery({ queryKey: ["public-experiences"], queryFn: ({ signal }) => experiences.listPublic({ signal }) });
}

export function usePublicVipProducts() {
  return useQuery({ queryKey: ["public-vip-products"], queryFn: async () => PUBLIC_VIP_PRODUCTS });
}
