"use client";
import type { HTMLAttributes } from "react";
import { useCompanyInventoryTotals } from "@/lib/useCompanyInventoryTotals";
export default function InventoryStockCard({recordType,recordId,...props}:HTMLAttributes<HTMLDivElement>&{recordType:string;recordId:string}){
 const stock=useCompanyInventoryTotals(recordType,recordId);
 // Zero ownership hides the card. Zero available stock still displays it.
 if(stock?.local_total===0)return null;
 return <div {...props}/>;
}
