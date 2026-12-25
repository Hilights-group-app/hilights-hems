export type LedGrouping = "pitch" | "brand";
export type LedEnvironment = "all" | "indoor" | "outdoor" | "unknown";
type Cabinet = {id:string;qty?:number;cabinet_model?:string|null};
type Model = {id:string;name:string;parsed?:{brand:string;model:string};matrix_rows?:Cabinet[]};
const compare=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"});
const clean=(value:string)=>value.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
/** Catalog labels that do not explicitly say Indoor/Outdoor. No guess from W or Transparent. */
const knownEnvironments:Record<string,"indoor"|"outdoor">={
  "absen - nt p2.6":"indoor",
  "hilights - p2.9":"indoor",
  "absen - lr 3.9-7.8":"outdoor",
};
export function ledModelPitch(name:string) {
  const value=name.replace(/,/g,".");
  const match=value.match(/(?:^|[^\d])(\d{1,2}\.\d{1,3})(?:\s*[-×x/]\s*(\d{1,2}\.\d{1,3}))?(?!\d)/i)
    ||value.match(/(?:^|[\s_-])p(?:h)?\s*(\d{1,2})(?![.\d])/i);
  if(!match)return {key:"unknown",label:"PH not specified",rank:Infinity};
  const first=Number(match[1]),second=match[2]?Number(match[2]):0;
  if(first<=0||first>50||second>50)return {key:"unknown",label:"PH not specified",rank:Infinity};
  return {key:second?`${first}x${second}`:String(first),label:second?`PH ${first} × ${second}`:`PH ${first}`,rank:first};
}
export function ledCabinetEnvironment(model:Model,row:Cabinet):"indoor"|"outdoor"|"both"|"unknown" {
  const read=(value:string)=>{const indoor=/\bindoor\b/i.test(value),outdoor=/\boutdoor\b/i.test(value);return indoor&&outdoor?"both":indoor?"indoor":outdoor?"outdoor":null;};
  return read(row.cabinet_model||"")||read(model.name)||knownEnvironments[clean(model.name)]||"unknown";
}
export function ledInventoryView<T extends Model>(models:readonly T[],grouping:LedGrouping="pitch",environment:LedEnvironment="all") {
  const groups=new Map<string,{key:string;label:string;rank:number;models:T[]}>();
  for(const model of models){
    const rows=model.matrix_rows?.filter(row=>(Number(row.qty)||0)>0&&(environment==="all"||ledCabinetEnvironment(model,row)===environment||environment!=="unknown"&&ledCabinetEnvironment(model,row)==="both"));
    if(!rows?.length)continue;
    const parsed=model.parsed||{brand:model.name.includes(" - ")?model.name.split(" - ")[0]:model.name.split(" ")[0],model:model.name};
    const pitch=ledModelPitch(parsed.model),label=grouping==="brand"?parsed.brand||"Other brands":pitch.label;
    const key=grouping==="brand"?clean(label):pitch.key;
    const group=groups.get(key)||{key,label,rank:grouping==="pitch"?pitch.rank:0,models:[]};
    group.models.push({...model,matrix_rows:rows});groups.set(key,group);
  }
  const ordered=[...groups.values()].sort((a,b)=>a.rank-b.rank||compare(a.label,b.label));
  return {groups:ordered,models:ordered.flatMap(group=>group.models)};
}
