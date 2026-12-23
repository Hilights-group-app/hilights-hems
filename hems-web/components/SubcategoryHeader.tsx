import { ReactNode } from "react";
import styles from "./LightingInventoryHeader.module.css";

export default function SubcategoryHeader({ title, right, filterSlotId }: {
  title: string;
  right?: ReactNode;
  filterSlotId?: string;
}) {
  return <header className={styles.header}>
    <div className={styles.top}>
      <h1 className={styles.title} title={title}>{title}</h1>
      {filterSlotId ? <div id={filterSlotId} className={styles.filterSlot} /> : null}
      {right ? <div className={styles.actions}>{right}</div> : null}
    </div>
  </header>;
}
