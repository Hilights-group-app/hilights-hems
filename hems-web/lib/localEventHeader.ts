import type { EquipmentList } from "./equipmentLists";

export function canEditLocalEventHeader(list: Pick<EquipmentList,"list_type"|"status"|"created_by"|"shared_with">, owner: string|null, role: string) {
  if (!owner || role==="project_manager" || list.list_type!=="local_event") return false;
  if (list.status==="draft") return role==="admin" || list.created_by===owner || Boolean(list.shared_with?.includes(owner));
  return role==="admin" && ["pending","active","partially_returned","closed"].includes(list.status);
}
function validDay(value:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}
export function localEventHeaderInput(_list: Pick<EquipmentList,"status"|"venue">, name: string, location: string, setup:string, dismantling:string) {
  const eventName=name.trim();
  if (!eventName || eventName.length>200) throw new Error("Enter an event name from 1 to 200 characters.");
  const venue=location.trim();
  if (!venue || venue.length>300) throw new Error("Enter a location from 1 to 300 characters.");
  if(!validDay(setup)||!validDay(dismantling)||dismantling<setup)throw new Error("Enter valid Setup and Dismantling dates. Dismantling must be on or after Setup.");
  return {eventName,venue,setup_date:setup,dismantling_date:dismantling};
}
