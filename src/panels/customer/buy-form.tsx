"use client";

import { useEffect, useRef, useState } from "react";
import { fillText } from "@/modules/customer-portal/fill-text";
import { priceBill } from "@/modules/customer-portal/price";
import type { BuyText } from "./buy-text";
import { shortPeso } from "./format";
import { MoneyField, readPeso } from "./money-field";

/** What is left of this year's goal after every bill we have, and the points it brings. */
export type BuyGoal = { leftCentavos: number; points: string; checking: boolean };

type Props = {
  percent: number;
  /** False while no gift year runs: then no bill counts. */
  counts: boolean;
  goal: BuyGoal | null;
  /** Said instead of the goal line when more spending changes nothing. */
  note: string | null;
  text: BuyText;
};

/** Works out one bill on the phone. Nothing is sent or saved. */
export function BuyForm({ percent, counts, goal, note, text }: Props) {
  const [total, setTotal] = useState("");
  const [excluded, setExcluded] = useState("");
  const [sale, setSale] = useState("");
  const [spoken, setSpoken] = useState("");

  const whole = readPeso(total) ?? 0;
  const noDiscount = readPeso(excluded) ?? 0;
  const onSale = readPeso(sale) ?? 0;
  const price = priceBill({ totalCentavos: whole, excludedCentavos: noDiscount, saleCentavos: onSale }, percent);
  const excludedOver = whole > 0 && noDiscount > whole;
  const saleOver = whole > 0 && !excludedOver && onSale > whole - noDiscount;
  const unread = [total, excluded, sale].some((typed) => typed.trim() && readPeso(typed) === null);
  const ready = whole > 0 && !unread && !excludedOver && !saleOver;
  const say = ready ? fillText(text.buySpoken, [shortPeso(price.discountCentavos), shortPeso(price.payCentavos)]) : "";

  useEffect(() => {
    // Screen readers hear the result once the typing stops, not at every key.
    const wait = setTimeout(() => setSpoken(say), 900);
    return () => clearTimeout(wait);
  }, [say]);

  // A wrong amount inside the fold stops the result, so the fold cannot hide it.
  const fold = useRef<HTMLDetailsElement>(null);
  const foldWrong = excludedOver || saleOver || [excluded, sale].some((typed) => typed.trim() && readPeso(typed) === null);
  const keepOpen = () => { if (foldWrong && fold.current) fold.current.open = true; };
  useEffect(keepOpen);

  const amount = (centavos: number) => (ready ? shortPeso(centavos) : "₱0");
  return (
    <div className="member-panel member-buy">
      <MoneyField id="buy-total" label={text.billTotal} wrong={text.amountWrong} value={total} onChange={setTotal} />
      <details ref={fold} className="member-fold" onToggle={keepOpen}>
        <summary>{text.billMore}</summary>
        <MoneyField id="buy-excluded" label={text.billExcluded} hint={text.billExcludedHint} wrong={text.amountWrong} error={excludedOver ? text.amountOver : null} value={excluded} onChange={setExcluded} />
        <MoneyField id="buy-sale" label={text.billSale} hint={text.billSaleHint} wrong={text.amountWrong} error={saleOver ? text.amountOver : null} value={sale} onChange={setSale} />
      </details>
      <dl className="member-facts member-buy__result">
        <div><dt>{text.yourDiscount}</dt><dd>{ready && price.discountCentavos > 0 ? "−" : ""}{amount(price.discountCentavos)}</dd></div>
        <div className="member-buy__pay"><dt>{text.youPay}</dt><dd>{amount(price.payCentavos)}</dd></div>
        {counts ? <div><dt>{text.countsToward}</dt><dd>{amount(price.countsCentavos)}</dd></div> : null}
      </dl>
      <p className="member-buy__goal">{note ?? (goal ? goalLine(goal, ready ? price.countsCentavos : 0, text) : null)}</p>
      <p className="member-rows__small">{text.buyEstimate}</p>
      <p role="status" className="tw:sr-only">{spoken}</p>
    </div>
  );
}

function goalLine({ leftCentavos, points, checking }: BuyGoal, countsCentavos: number, text: BuyText): string {
  const left = leftCentavos - countsCentavos;
  const line = left <= 0 ? fillText(text.buyGoalEnough, [points]) : fillText(countsCentavos > 0 ? text.buyGoalAfter : text.buyGoalNow, [shortPeso(left), points]);
  return checking ? `${line} ${text.buyWithChecking}` : line;
}
