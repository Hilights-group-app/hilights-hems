"use client";
import EquipmentListMatrixQuantityAction from "./EquipmentListMatrixQuantityAction";
import { useRepairStatus } from "@/lib/useRepairStatus";

export default function QuantityOnlyListAction(props: Parameters<typeof EquipmentListMatrixQuantityAction>[0]) {
  const repair = useRepairStatus();
  const held = repair.rows.filter(row => row.inventory_record_type === "matrix_model" && row.inventory_record_id === props.target.id)
    .reduce((sum, row) => sum + row.quantity, 0);
  return <EquipmentListMatrixQuantityAction {...props} target={{ ...props.target, activeMaintenance: held }} />;
}
