/** Maps links only: no external requests, API keys or untrusted URL schemes. */
export function normalizeCalendarLocationLink(value:string):string {
  const text=String(value||"").trim();
  if(!text)return "";
  if(text.length>2048||/[\s<>\\]/.test(text))throw new Error("Paste a valid Maps link up to 2048 characters.");
  let url:URL;try{url=new URL(text);}catch{throw new Error("Paste a complete https:// Maps link.");}
  const host=url.hostname.toLowerCase(),path=url.pathname;
  const supported=(host==="www.google.com"||host==="google.com")&&/^\/maps(?:\/|$)/.test(path)
    ||host==="maps.google.com"||host==="maps.app.goo.gl"&&path.length>1||host==="goo.gl"&&path.startsWith("/maps/")
    ||host==="maps.apple.com"||(host==="bing.com"||host==="www.bing.com")&&/^\/maps(?:\/|$)/.test(path)
    ||host==="openstreetmap.org"||host==="www.openstreetmap.org";
  if(url.protocol!=="https:"||url.username||url.password||url.port||!supported)throw new Error("Use a Google Maps, Apple Maps, Bing Maps or OpenStreetMap link.");
  return url.href;
}
export function calendarMapsSearch(venue:string):string {
  const query=String(venue||"").trim().slice(0,200);
  return query?`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`:"";
}
export function calendarLocationHref(venue:string,link?:string|null):string {
  if(link){try{return normalizeCalendarLocationLink(link);}catch{/* Old invalid data never becomes a clickable unsafe URL. */}}
  return calendarMapsSearch(venue);
}
export function calendarDetailPayload(type:string,clientName:string,locationLink:string){
  const client=type==="local_event"?String(clientName||"").trim():"";
  if(client.length>160)throw new Error("Use a client name up to 160 characters.");
  return {p_client_name:client,p_location_url:normalizeCalendarLocationLink(locationLink)};
}
