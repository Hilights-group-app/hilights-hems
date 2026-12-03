"use client";

import {useEffect,useMemo,useState} from "react";
import {createClient} from "@/lib/supabase/client";

/** Display capability only; every calendar write is authorized again in SQL. */
export function useCalendarPermissions(owner:string){
  const client=useMemo(()=>createClient(),[]);
  const [state,setState]=useState({owner:"",canEdit:false,loading:true,error:""});
  useEffect(()=>{
    let current=true,version=0,controller:AbortController|undefined;
    async function load(){
      controller?.abort();const abort=new AbortController();controller=abort;const request=++version;
      if(!owner){setState({owner:"",canEdit:false,loading:false,error:""});return;}
      setState(previous=>({...previous,owner,canEdit:previous.owner===owner&&previous.canEdit,loading:true,error:""}));
      const timer=window.setTimeout(()=>abort.abort(),15000);
      try{
        const {data,error}=await client.rpc("hems_calendar_access").abortSignal(abort.signal);
        if(error)throw error;
        if(data?.user_id!==owner||typeof data.can_edit!=="boolean")throw new Error("Invalid calendar access response.");
        if(current&&request===version)setState({owner,canEdit:data.can_edit===true&&["admin","project_manager"].includes(data.role),loading:false,error:""});
      }catch{
        if(current&&request===version)setState({owner,canEdit:false,loading:false,error:"Could not confirm calendar permissions. Install calendar-project-manager.sql, then refresh."});
      }finally{window.clearTimeout(timer);}
    }
    void load();window.addEventListener("focus",load);
    return()=>{current=false;++version;controller?.abort();window.removeEventListener("focus",load);};
  },[client,owner]);
  return state.owner===owner?state:{owner,canEdit:false,loading:Boolean(owner),error:""};
}
