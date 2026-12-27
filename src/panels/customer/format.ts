import { formatPeso } from "@/shared/lib/money";

/** Pesos without ".00" on whole amounts, which are easier to read. */
export const shortPeso = (centavos: number) => formatPeso(centavos).replace(/\.00$/, "");
