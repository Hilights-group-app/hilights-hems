// app/inventory/[category]/[subcategory]/led-report/[rowId]/page.tsx
import { use } from "react";
import LedEventReportsClient from "@/components/LedEventReportsClient";

type ParamsObj = {
  category: string;
  subcategory: string;
  rowId: string;
};

export default function Page({
  params,
  searchParams,
}: {
  params: ParamsObj | Promise<ParamsObj>;
  searchParams?: { report?: string } | Promise<{ report?: string }>;
}) {
  const p = (params as any)?.then
    ? use(params as Promise<ParamsObj>)
    : (params as ParamsObj);
  const query = searchParams && "then" in searchParams ? use(searchParams) : searchParams;

  return (
    <LedEventReportsClient
      key={`${p.category}:${p.subcategory}:${p.rowId}`}
      category={p.category}
      subcategory={p.subcategory}
      rowId={p.rowId}
      initialReportId={typeof query?.report === "string" ? query.report : null}
    />
  );
}
