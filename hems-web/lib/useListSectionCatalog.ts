"use client";
import { useEffect,useState } from "react";
import { readCatalog,CATALOG_CHANGED_EVENT,type Catalog } from "./catalogStore";

/** Reuse the existing cached catalog so custom section names match Inventory. */
export function useListSectionCatalog() {
  const [catalog,setCatalog]=useState<Catalog>();
  useEffect(()=>{let current=true,version=0;
    const refresh=()=>{const request=++version;void readCatalog().then(value=>{if(current&&request===version)setCatalog(value);}).catch(()=>{});};
    refresh();window.addEventListener(CATALOG_CHANGED_EVENT,refresh);
    return()=>{current=false;window.removeEventListener(CATALOG_CHANGED_EVENT,refresh);};
  },[]);
  return catalog;
}
