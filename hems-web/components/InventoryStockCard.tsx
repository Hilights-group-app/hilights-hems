"use client";
import type { HTMLAttributes } from "react";
import { useCompanyInventoryTotals } from "@/lib/useCompanyInventoryTotals";
export default function InventoryStockCard({recordType,recordId,showEmpty=false,...props}:HTMLAttributes<HTMLDivElement>&{recordType:string;recordId:string;showEmpty?:boolean}){
 const stock=useCompanyInventoryTotals(recordType,recordId);
 // The cable editor can finish an empty group. Other zero-owned stock stays hidden.
 if(stock?.local_total===0&&!showEmpty)return null;
 return <div {...props}/>;
}
