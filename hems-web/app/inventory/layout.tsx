import InventoryBranchBoundary from "@/components/InventoryBranchBoundary";

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  return <InventoryBranchBoundary>{children}</InventoryBranchBoundary>;
}
