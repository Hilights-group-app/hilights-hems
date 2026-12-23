"use client";

import { ReactNode } from "react";
import SubcategoryHeader from "@/components/SubcategoryHeader";
import NavigationFeedbackLink from "@/components/NavigationFeedbackLink";
import { ArrowLeft } from "lucide-react";
import InventoryStockPdfButton from "@/components/InventoryStockPdfButton";

export default function SubcategoryShellClient({
  title,
  children,
  stockSubcategoryId,
  stockPath,
}: {
  title: string;
  children: ReactNode;
  stockSubcategoryId?: string | null;
  stockPath?: string;
}) {
  const lighting = stockPath === "/inventory/lighting/lighting-fixtures";
  const actions = (<>
    {stockSubcategoryId ? <InventoryStockPdfButton key={`${stockSubcategoryId}:${stockPath}`} subcategoryId={stockSubcategoryId} stockPath={stockPath} /> : null}
    <NavigationFeedbackLink href="/inventory" aria-label="Back to Inventory" title="Back to Inventory" loadingLabel={null} className="inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-[11px] font-medium text-gray-700 hover:bg-gray-50">
      <ArrowLeft size={14} aria-hidden="true" />
    </NavigationFeedbackLink>
  </>);
  return (
    <div className="space-y-3">
      <SubcategoryHeader
        title={title}
        filterSlotId={lighting ? "lighting-inventory-filters" : undefined}
        right={actions}
      />

      {children}
    </div>
  );
}
