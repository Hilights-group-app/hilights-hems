"use client";

import React, { useId, useRef, useState } from "react";
import { ChevronDown, ImagePlus, X } from "lucide-react";
import { parsePcsPerBox } from "@/lib/inventoryPacking";
import { ledModelNameForSave, ledWholeQuantity, type LedCabinetDraft, type LedUsage } from "@/lib/ledCabinetTools";
import styles from "./LedCabinetEditor.module.css";

export default function LedCabinetEditor({ initial, mode, photo, disabled = false, identityLocked = false,
  brands = [], modelNames = [], sizes = [], available, maintenance, sharedCabinets = 1,
  onSave, onClose, onUploadPhoto, onSearchPhoto, onRemovePhoto, actions,
}: {
  initial: LedCabinetDraft; mode: "edit" | "create" | "add-cabinet"; photo: string | null;
  disabled?: boolean; identityLocked?: boolean; brands?: string[]; modelNames?: string[]; sizes?: string[];
  available?: number; maintenance?: number; sharedCabinets?: number;
  onSave: (draft: LedCabinetDraft, photo: string | null) => Promise<void>;
  onClose?: () => void; onUploadPhoto: () => void; onSearchPhoto: (query: string) => void;
  onRemovePhoto: () => void; actions?: React.ReactNode;
}) {
  const [draft, setDraft] = useState(initial), [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(""), [photoMenu, setPhotoMenu] = useState(false);
  const busy = useRef(false), id = useId(), locked = disabled || saving;
  const set = <K extends keyof LedCabinetDraft>(key: K, value: LedCabinetDraft[K]) => {
    setDraft(current => ({ ...current, [key]: value })); setMessage("");
  };
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (locked || busy.current) return;
    try {
      ledModelNameForSave(draft);
      if (!draft.size.trim()) throw new Error("Enter cabinet size.");
      ledWholeQuantity(draft.quantity, mode === "edit" ? 0 : 1);
      parsePcsPerBox(draft.packing);
      busy.current = true; setSaving(true); setMessage("");
      await onSave(draft, photo);
      setMessage("Saved");
    } catch (error) {
      setMessage((error as Error).message || "Could not save this cabinet.");
    } finally { busy.current = false; setSaving(false); }
  }
  return <section data-led-sidebar-tools="true" className={styles.panel}>
    <div className={styles.heading}>
      <h2>{mode === "edit" ? "Edit LED cabinet" : mode === "add-cabinet" ? "Add cabinet" : "Add LED screen"}</h2>
      {onClose ? <button type="button" className={styles.close} aria-label="Close LED editor" disabled={saving} onClick={onClose}><X size={14}/></button> : null}
    </div>
    <form onSubmit={save} data-led-cabinet-editor={mode}>
      <fieldset disabled={locked} className={styles.fields}>
        <label>Brand
          <input list={`${id}-brands`} value={draft.brand} disabled={identityLocked || locked} onChange={e => set("brand", e.target.value)} autoComplete="off" placeholder="e.g. Absen" required />
        </label>
        <datalist id={`${id}-brands`}>{brands.map(brand => <option key={brand} value={brand}/>)}</datalist>
        <label>Model / PH
          <input list={`${id}-models`} value={draft.model} disabled={identityLocked || locked} onChange={e => set("model", e.target.value)} autoComplete="off" placeholder="e.g. NT P2.6" required />
        </label>
        <datalist id={`${id}-models`}>{modelNames.map(name => <option key={name} value={name}/>)}</datalist>
        <div className={styles.pair}>
          <label>Size
            <input list={`${id}-sizes`} value={draft.size} onChange={e => set("size", e.target.value)} placeholder="500 × 500 mm" required />
          </label>
          <label>Indoor / Outdoor
            <select value={draft.environment} disabled={identityLocked || locked} onChange={e => set("environment", e.target.value as LedUsage)} required>
              <option value="unknown" disabled>Select</option><option value="indoor">Indoor</option><option value="outdoor">Outdoor</option><option value="both">Both</option>
            </select>
          </label>
        </div>
        <datalist id={`${id}-sizes`}>{sizes.map(size => <option key={size} value={size}/>)}</datalist>
        {mode === "edit" && sharedCabinets > 1 ? <p className={styles.hint}>Brand, model and Indoor / Outdoor apply to this model’s {sharedCabinets} cabinet sizes.</p> : null}
        <label><span>Cabinet type <small className={styles.optional}>(optional)</small></span>
          <input value={draft.cabinetType} onChange={e => set("cabinetType", e.target.value)} placeholder="Straight / Curve / Flexible" />
        </label>
        <div className={styles.pair}>
          <label>Total cabinets
            <input type="number" min={mode === "edit" ? 0 : 1} max={2147483647} step={1} inputMode="numeric" value={draft.quantity} onChange={e => set("quantity", e.target.value)} placeholder="Pcs" required />
          </label>
          <label><span>Pcs / box <small className={styles.optional}>(optional)</small></span>
            <input type="number" min={1} max={1000000} step={1} inputMode="numeric" value={draft.packing} onChange={e => set("packing", e.target.value)} placeholder="e.g. 8" />
          </label>
        </div>
        {mode === "edit" ? <div className={styles.stock} aria-label="Current cabinet stock">
          <span>Available <strong>{available ?? 0}</strong></span><span>Maintenance <strong>{maintenance ?? 0}</strong></span>
        </div> : null}
        <details className={styles.description}>
          <summary>Description <span>(optional)</span></summary>
          <textarea value={draft.description} onChange={e => set("description", e.target.value)} rows={3} placeholder="One detail per line" aria-label="LED model description" disabled={identityLocked || locked}/>
        </details>
        <div className={styles.photo}>
          {photo ? <img src={photo} alt="LED cabinet" /> : <span className={styles.photoEmpty}><ImagePlus size={19}/></span>}
          <div className={styles.photoAction}>
            <button type="button" aria-expanded={photoMenu} className={styles.secondary} onClick={() => setPhotoMenu(v => !v)}>{photo ? "Change photo" : "Add photo"}<ChevronDown size={12}/></button>
            {photoMenu ? <div className={styles.photoMenu}>
              <button type="button" onClick={() => { setPhotoMenu(false); onUploadPhoto(); }}>Upload photo</button>
              <button type="button" onClick={() => { setPhotoMenu(false); onSearchPhoto(`${draft.brand} ${draft.model} ${draft.size} ${draft.cabinetType} LED cabinet`.trim()); }}>Search photo</button>
              {photo ? <button type="button" onClick={() => { setPhotoMenu(false); onRemovePhoto(); }}>Remove photo</button> : null}
            </div> : null}
          </div>
        </div>
        <button className={styles.save} type="submit">{saving ? "Saving…" : mode === "edit" ? "Save changes" : "＋ Add cabinet"}</button>
      </fieldset>
      {message ? <p role={message === "Saved" ? "status" : "alert"} className={message === "Saved" ? styles.success : styles.error}>{message}</p> : null}
    </form>
    {actions ? <div className={styles.actions}>{actions}</div> : null}
  </section>;
}
