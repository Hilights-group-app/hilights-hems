"use client";
import { useEffect,useRef,type RefObject } from "react";

export function useModalFocus(ref: RefObject<HTMLElement|null>,canClose: boolean,onClose:()=>void) {
  const actions=useRef({canClose,onClose});actions.current={canClose,onClose};
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const controls=()=>Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')||[]);
    (ref.current?.querySelector<HTMLElement>('[data-initial-focus]')||controls()[0])?.focus();
    const keydown=(event: KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();if(actions.current.canClose)actions.current.onClose();return;}
      if(event.key!=="Tab")return;const elements=controls(),first=elements[0],last=elements.at(-1);
      if(!first){event.preventDefault();return;}
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    document.addEventListener("keydown",keydown);
    return()=>{document.removeEventListener("keydown",keydown);document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();};
  },[ref]);
}
