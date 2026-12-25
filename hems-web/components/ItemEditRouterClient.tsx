"use client";

import InventoryRouteLoading from "@/components/InventoryRouteLoading";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SubcategoryType } from "@/lib/catalogStore";
import { getSubcategoryType } from "@/lib/subcategoryRegistry";

import QuantityFixtureReportClient from "@/components/QuantityFixtureReportClient";
import ItemEditClientSerializedUnits from "@/components/ItemEditClientSerializedUnits";
import ItemEditClientChainHoistUnits from "@/components/ItemEditClientChainHoistUnits";
import ItemEditClientProjectorUnits from "@/components/ItemEditClientProjectorUnits";

export default function ItemEditRouterClient({
  category,
  subcategory,
  itemId,
}: {
  category: string;
  subcategory: string;
  itemId: string;
}) {
  const routeKey = `${category}:${subcategory}:${itemId}`;
  const [resolvedRoute, setResolvedRoute] = useState<{ key: string; type: SubcategoryType; quantityOnly: boolean } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function resolveReportType() {
      try {
        const type = await getSubcategoryType(category, subcategory);
        let quantityOnly = false;
        if (type === "fixture_units" || type === "lighting" || type === "lens_units") {
          const result = await createClient().from("matrix_models").select("id")
            .eq("id", itemId).eq("quantity_only", true).maybeSingle();
          if (result.error) throw result.error;
          quantityOnly = Boolean(result.data);
        }
        if (!cancelled) {
          setError(null);
          setResolvedRoute({ key: routeKey, type, quantityOnly });
        }
      } catch {
        if (!cancelled) setError({ key: routeKey, message: "The report could not be loaded. Please retry." });
      }
    }
    void resolveReportType();

    return () => {
      cancelled = true;
    };
  }, [category, subcategory, itemId, routeKey, attempt]);

  if (error?.key === routeKey) {
    return <div role="alert" className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">
      {error.message}
      <button type="button" className="ml-3 underline" onClick={() => { setError(null); setAttempt(value => value + 1); }}>Retry</button>
    </div>;
  }
  if (resolvedRoute?.key !== routeKey) return <InventoryRouteLoading />;
  const type = resolvedRoute.type;
  if (resolvedRoute.quantityOnly) return category === "lighting" && subcategory === "lighting-fixtures"
    ? <QuantityFixtureReportClient category={category} subcategory={subcategory} itemId={itemId} />
    : <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm">Quantity-only item. <Link href={`/inventory/${category}/${subcategory}`} className="underline">Back to Inventory</Link></div>;

  if (type === "chain_hoist_units") {
    return (
      <ItemEditClientChainHoistUnits
        category={category}
        subcategory={subcategory}
        itemId={itemId}
      />
    );
  }

  if (type === "projector_units") {
    return (
      <ItemEditClientProjectorUnits
        category={category}
        subcategory={subcategory}
        itemId={itemId}
      />
    );
  }

    return (
  <ItemEditClientSerializedUnits
    category={category}
    subcategory={subcategory}
    itemId={itemId}
  />
);
}
