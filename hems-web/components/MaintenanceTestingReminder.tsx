"use client";
import { useEffect,useRef,useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ClipboardCheck,ArrowUpRight,X } from "lucide-react";
import { useActionNotifications,type ActionNotification,type ActionInboxScope } from "@/components/ActionNotificationsProvider";
import { getUserId,getUserRole } from "@/lib/authStore";
import { workspaceBranch } from "@/lib/branchScope";
import { isOffline } from "@/lib/offline";
import { useModalFocus } from "@/lib/useModalFocus";
import { MAINTENANCE_REMINDER_DELAY,maintenanceTestingTasks,maintenanceReminderSignature,maintenanceReminderDue,
  readMaintenanceReminderDismissal,type MaintenanceReminderDismissal } from "@/lib/maintenanceReminder";

export default function MaintenanceTestingReminder() {
  const inbox=useActionNotifications(),owner=getUserId(),branch=workspaceBranch();
  if(typeof document==='undefined'||!owner||owner!==inbox.scope.owner||branch!==inbox.scope.branch
    ||!['head','admin','technical_director'].includes(getUserRole()||''))return null;
  return <ScopedTestingReminder key={`${owner}:${branch}`} scope={inbox.scope} tasks={maintenanceTestingTasks(inbox.tasks)}/>;
}

function ScopedTestingReminder({scope,tasks}:{scope:ActionInboxScope;tasks:ActionNotification[]}) {
  const key=`hems:maintenance-testing-reminder:v1:${scope.owner}:${scope.branch}`;
  const [dismissed,setDismissed]=useState<MaintenanceReminderDismissal|null>(()=>{
    try{return readMaintenanceReminderDismissal(sessionStorage.getItem(key),Date.now());}catch{return null;}
  });
  const [now,setNow]=useState(Date.now),lastRequest=useRef(0);
  const signature=maintenanceReminderSignature(tasks),due=maintenanceReminderDue(tasks,dismissed,now);
  const visible=typeof document!=='undefined'&&document.visibilityState!=='hidden'&&!isOffline();
  useEffect(()=>{
    const wake=()=>{if(document.visibilityState!=='hidden')setNow(Date.now());};
    const timer=window.setInterval(wake,15000);
    window.addEventListener('focus',wake);window.addEventListener('online',wake);window.addEventListener('offline',wake);document.addEventListener('visibilitychange',wake);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);window.removeEventListener('offline',wake);document.removeEventListener('visibilitychange',wake);};
  },[]);
  useEffect(()=>{
    // Recheck the live task queue before resurfacing a dismissed reminder. No page reload.
    if(!due||!visible||now-scope.checkedAt<60000||now-lastRequest.current<60000)return;
    lastRequest.current=now;window.dispatchEvent(new Event('hems:maintenance-requests-change'));
  },[due,visible,now,scope.checkedAt,signature]);
  function dismiss(){
    const next={signature,until:Date.now()+MAINTENANCE_REMINDER_DELAY};setDismissed(next);setNow(Date.now());
    try{sessionStorage.setItem(key,JSON.stringify(next));}catch{/* In-memory snooze still works. */}
  }
  const anotherDialog=typeof document!=='undefined'&&Boolean(document.querySelector('[role="dialog"][aria-modal="true"]:not([data-maintenance-reminder])'));
  if(!due||!visible||!scope.checkedAt||now-scope.checkedAt>=75000||anotherDialog)return null;
  return <TestingReminderWindow branch={scope.branch} tasks={tasks} onClose={dismiss}/>;
}

function TestingReminderWindow({branch,tasks,onClose}:{branch:string;tasks:ActionNotification[];onClose:()=>void}) {
  const ref=useRef<HTMLDivElement|null>(null);useModalFocus(ref,true,onClose);
  return createPortal(<div role="dialog" aria-modal="true" aria-labelledby="maintenance-testing-title" data-maintenance-reminder className="fixed inset-0 z-[10020] flex items-center justify-center p-4 sm:p-6">
    <button type="button" aria-label="Close testing reminder" onClick={onClose} className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"/>
    <div ref={ref} className="relative flex max-h-[80dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
      <header className="flex items-start justify-between gap-4 border-b border-gray-100 p-5 sm:p-6">
        <div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet-100 text-violet-700"><ClipboardCheck size={23}/></span>
          <div><p className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">{branch==='ksa'?'KSA':'UAE'} · Maintenance return</p><h2 id="maintenance-testing-title" className="mt-1 text-lg font-bold leading-6 text-gray-900 sm:text-xl">Equipment is ready for testing</h2></div></div>
        <button data-initial-focus type="button" aria-label="Close" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 p-2 text-gray-500 hover:bg-gray-200"><X size={18}/></button>
      </header>
      <div className="min-h-0 space-y-3 overflow-y-auto p-5 sm:p-6"><p className="text-sm leading-6 text-gray-600">These items have returned from maintenance. Please test them and mark them Tested.</p>
        <ul className="space-y-2">{tasks.map(task=><li key={task.id} className="rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5"><p className="break-words text-sm font-medium leading-6 text-gray-800">{task.message}</p>
          <Link href={task.href} prefetch={false} onClick={onClose} className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-violet-700 px-3 text-xs font-semibold text-white hover:bg-violet-800">Open list to test<ArrowUpRight size={14}/></Link></li>)}</ul>
      </div>
      <footer className="border-t border-gray-100 px-5 py-4 text-xs leading-5 text-gray-500 sm:px-6">You can close this reminder. It will return in 5 minutes while testing is still pending.</footer>
    </div>
  </div>,document.body);
}
