"use client";
import { useEffect } from "react";
import { switchWorkspaceBranch } from "@/lib/inventoryBranch";
import InventoryRouteLoading from "@/components/InventoryRouteLoading";

export default function KsaInventoryPage() {
  useEffect(() => { switchWorkspaceBranch("ksa", "/inventory"); }, []);
  return <InventoryRouteLoading />;
}
