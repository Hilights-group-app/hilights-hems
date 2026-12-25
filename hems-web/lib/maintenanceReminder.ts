import type { ActionNotification } from "@/components/ActionNotificationsProvider";
export const MAINTENANCE_REMINDER_DELAY=5*60*1000;
export type MaintenanceReminderDismissal={signature:string;until:number};
export function maintenanceTestingTasks(tasks:ActionNotification[]) {
  return tasks.filter(task=>task.kind==='testing' && typeof task.id==='string' && task.id.startsWith('testing:')
    && typeof task.message==='string' && /^\/inventory\/lists\/[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(task.href));
}
export function maintenanceReminderSignature(tasks:ActionNotification[]) {
  return JSON.stringify(tasks.map(task=>[task.id,task.message,task.created_at]).sort((a,b)=>a[0].localeCompare(b[0])));
}
export function readMaintenanceReminderDismissal(value:string|null,now:number):MaintenanceReminderDismissal|null {
  try{const data=JSON.parse(value||'null');return data&&typeof data.signature==='string'&&Number.isSafeInteger(data.until)
    &&data.until>now&&data.until<=now+MAINTENANCE_REMINDER_DELAY?data:null;}catch{return null;}
}
export function maintenanceReminderDue(tasks:ActionNotification[],dismissed:MaintenanceReminderDismissal|null,now:number) {
  return tasks.length>0&&(!dismissed||dismissed.signature!==maintenanceReminderSignature(tasks)||dismissed.until<=now);
}
