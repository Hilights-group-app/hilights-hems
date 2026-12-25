import type { EquipmentListItem } from "./equipmentLists";
import type { Catalog } from "./catalogStore";
import { equipmentSubcategoryKey } from "./equipmentListOrder";

const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const key=(value:unknown)=>text(value).toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const words:Record<string,string>={dmx:'DMX',led:'LED',sdi:'SDI',hdmi:'HDMI',dvi:'DVI',vga:'VGA',rf:'RF',pa:'PA',sfx:'SFX',av:'AV',it:'IT',utp:'UTP',xlr:'XLR',usb:'USB',rj45:'RJ45',lcd:'LCD',cat6:'CAT6',and:'&'};
const labels:Record<string,string>={
  'lighting-fixtures':'Lighting Fixtures','lighting-accessories':'Lighting Accessories','lighting-controllers':'Lighting Controllers',
  'dmx-splitters-and-art-net':'DMX Splitters & Art-Net','dmx-cable':'DMX Cables','atmospheric-effects-sfx':'Atmospheric Effects / SFX','led-strip':'LED Strips',
  'led-screen':'LED Screen','truss':'Truss','chain-hoist':'Chain Hoists','chain-hoists':'Chain Hoists',
};
const title=(value:string)=>value.split(/[-_\s]+/).filter(Boolean).map(word=>words[word.toLowerCase()]||word[0].toUpperCase()+word.slice(1).toLowerCase()).join(' ');

/** Display metadata only: item IDs, saved rank, quantities and stock remain intact. */
export function listSection(item:EquipmentListItem|undefined,catalog?:Catalog) {
  if(!item)return {key:'equipment:other',label:'Equipment'};
  const custom=item.inventory_record_type==='item'||item.metadata?.custom_item===true||item.metadata?.custom_item==='true';
  const originalCategory=key(item.metadata?.category),category=key(custom&&item.draft_category?item.draft_category:item.metadata?.category)||'equipment';
  const movedCustom=custom&&Boolean(originalCategory)&&category!==originalCategory;
  const subcategory=movedCustom?'':equipmentSubcategoryKey(item.metadata?.subcategory);
  const categoryRecord=catalog?.categories.find(row=>key(row.slug)===category);
  const subcategoryRecord=categoryRecord?.subcategories?.find(row=>equipmentSubcategoryKey(row.slug)===subcategory);
  const categoryName=categoryRecord?.name||title(category);
  const label=subcategoryRecord?.name||(!movedCustom&&text(item.metadata?.subcategory_name))||labels[subcategory]
    ||(subcategory?title(subcategory):custom?`${categoryName} · Custom Items`:categoryName);
  return {key:`${category}:${subcategory||(custom?'custom':'other')}`,label};
}

/** Consolidate each section once; preserve saved order inside each section. */
export function orderListSections<T extends {items:EquipmentListItem[]}>(groups:readonly T[]):T[] {
  const sections=new Map<string,T[]>();
  for(const group of groups){const name=listSection(group.items[0]).key,section=sections.get(name);if(section)section.push(group);else sections.set(name,[group]);}
  return Array.from(sections.values()).flat();
}
