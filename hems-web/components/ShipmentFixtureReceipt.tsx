"use client";

import { useState } from "react";
import type { EquipmentList, EquipmentListItem } from "@/lib/equipmentLists";
import { canBatchReceiveSerials, isBranchSerialReceipt, isLightingFixtureSerial, isOutstandingSerial } from "@/lib/serialBatchReceive";
import SerialBatchReceiveDialog from "./SerialBatchReceiveDialog";
import styles from "./ActiveListEquipmentTable.module.css";

/** Receive the outstanding serials from this fixture row only. */
export default function ShipmentFixtureReceipt({ list, items, title, canReceive, busy, onConfirm, onRefresh }: {
  list: EquipmentList; items: EquipmentListItem[]; title: string; canReceive: boolean; busy: boolean;
  onConfirm: (items: EquipmentListItem[]) => Promise<boolean>; onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const fixtures = items.filter(isLightingFixtureSerial), count = fixtures.filter(isOutstandingSerial).length;
  if (!isBranchSerialReceipt(list) || !canBatchReceiveSerials(list,canReceive) || count === 0) return null;
  return <>
    <button type="button" disabled={busy} className={styles.shipmentReceiveButton}
      aria-label={`Receive all ${title} fixtures (${count})`} title={`Receive the outstanding serials of ${title}`}
      onClick={() => setOpen(true)}>Receive all fixtures ({count})</button>
    {open ? <SerialBatchReceiveDialog list={list} title={title} items={fixtures}
      canReceive={canReceive} busy={busy} selectAllOnOpen onConfirm={onConfirm}
      onClose={() => setOpen(false)} onRefresh={() => { setOpen(false); onRefresh(); }} /> : null}
  </>;
}
