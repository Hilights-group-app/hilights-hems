"use client";
import { useEffect,useRef,useState } from "react";
import { uploadEquipmentPhoto } from "@/lib/imageUploads";
export default function FixtureRowPhotos({rowNo,photos,editable,disabled,onChange,onBusy}:{rowNo:number;photos:string[];editable:boolean;disabled:boolean;onChange:(photos:string[])=>void;onBusy:(busy:boolean)=>void}) {
  const upload=useRef<HTMLInputElement|null>(null),camera=useRef<HTMLInputElement|null>(null),alive=useRef(true),lock=useRef(false);
  const [error,setError]=useState(""),[show,setShow]=useState(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  async function pick(files:FileList|null){
    if(!editable||disabled||lock.current||!files?.length)return;
    lock.current=true;onBusy(true);setError("");
    try{const urls=await Promise.all(Array.from(files).slice(0,3-photos.length).map(file=>uploadEquipmentPhoto(file,"report")));
      if(alive.current){onChange([...photos,...urls].slice(0,3));setShow(true);}
    }catch(failure){if(alive.current)setError((failure as Error).message||"Photo upload failed.");}
    finally{lock.current=false;if(alive.current)onBusy(false);}
  }
  return <div className="min-w-0">
    <select aria-label={`Photos for fixture ${rowNo}`} value="" disabled={disabled} onChange={event=>{const value=event.target.value;if(value==="upload")upload.current?.click();else if(value==="camera")camera.current?.click();else if(value==="view")setShow(!show);}} className="h-8 w-full rounded-lg border border-gray-300 bg-white px-1 text-[10px] text-gray-700 max-[600px]:h-10 max-[600px]:text-base">
      <option value="">Photos ({photos.length})</option>{editable?<><option value="upload" disabled={photos.length>=3}>Upload photos</option><option value="camera" disabled={photos.length>=3}>Take photo</option></>:null}<option value="view" disabled={!photos.length}>{show?"Hide photos":"View photos"}</option>
    </select>
    {editable?<><input ref={upload} aria-label={`Upload photos for fixture ${rowNo}`} type="file" accept="image/*" multiple hidden onChange={event=>{void pick(event.target.files);event.target.value="";}}/><input ref={camera} aria-label={`Take photo for fixture ${rowNo}`} type="file" accept="image/*" capture="environment" hidden onChange={event=>{void pick(event.target.files);event.target.value="";}}/></>:null}
    {show?<div className="mt-1 flex flex-wrap gap-1">{photos.map((photo,index)=><div key={photo} className="relative"><a href={photo} target="_blank" rel="noopener noreferrer"><img src={photo} alt={`Fixture ${rowNo} photo ${index+1}`} className="h-11 w-11 rounded border border-gray-200 object-cover"/></a>{editable?<button type="button" aria-label={`Remove photo ${index+1} from fixture ${rowNo}`} disabled={disabled} onClick={()=>onChange(photos.filter((_,n)=>n!==index))} className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-white text-xs text-red-700 shadow">×</button>:null}</div>)}</div>:null}
    {error?<p role="alert" className="mt-1 text-[10px] text-red-700">{error}</p>:null}
  </div>;
}
