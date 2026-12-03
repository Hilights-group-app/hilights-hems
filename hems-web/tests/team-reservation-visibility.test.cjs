const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const patch=read('supabase/team-reservation-visibility.sql');
function definition(sql,name){
 const match=new RegExp('create or replace function public\\.'+name+'\\(', 'i').exec(sql);
 assert.ok(match,'function exists: '+name);
 const rest=sql.slice(match.index),tag=/\bas\s+(\$[a-z_]*\$)/i.exec(rest);
 assert.ok(tag);const end=rest.indexOf(tag[1],tag.index+tag[0].length);
 assert.ok(end>0);return rest.slice(0,end+tag[1].length)+';';
}
function bodyHash(sql){
 const fn=definition(sql,'hems_pending_reservation_labels'),tag=/\bas\s+(\$[a-z_]*\$)/i.exec(fn);
 const body=fn.slice(tag.index+tag[0].length,fn.lastIndexOf(tag[1])).replace(/\r/g,'').replace(/^[ \n\t]+|[ \n\t]+$/g,'');
 return crypto.createHash('md5').update(body).digest('hex');
}
test('team visibility patch accepts only the original or its own exact function body',()=>{
 const old=bodyHash(read('supabase/reserved-labels-and-dates.sql')),next=bodyHash(patch);
 assert.ok(patch.includes("'"+old+"'"));assert.ok(patch.includes("'"+next+"'"));
 assert.doesNotMatch(patch,/NEW_TEAM_LABEL_HASH/);
});
test('only Pending reservation labels are shared: list RLS and stock calculations stay untouched',()=>{
 assert.match(patch,/not in \('admin','warehouse_manager','head','viewer'\)/);
 assert.match(patch,/l.status::text='pending'/);
 assert.match(patch,/upper\(c.span\)>today/);
 assert.doesNotMatch(patch,/hems_can_view_equipment_list|\b(create|drop|alter) policy|\balter table|\b(update|insert into|delete from) public\./i);
 assert.doesNotMatch(patch,/create or replace function public\.(?!hems_pending_reservation_labels)/i);
 assert.match(patch,/revoke all on function public.hems_pending_reservation_labels\(daterange\) from public,anon,authenticated/);
});
test('shared feed listener uses the existing channel and keeps date-context request scoping',()=>{
 const store=read('lib/usePendingReservations.ts');
 assert.match(store,/"hems:equipment-list-feed-change"/);
 assert.match(store,/p_list_id:id\|\|null/);
 assert.doesNotMatch(store,/\.channel\(|setInterval\(/);
});

// Optional isolated PostgreSQL regression. Never connects to a live database.
// HEMS_PGLITE_MODULE may point to an existing @electric-sql/pglite install.
let PGlite;try{({PGlite}=require(process.env.HEMS_PGLITE_MODULE||'@electric-sql/pglite'));}catch{}
test('PostgreSQL: all team roles see submitted bookings without extra list access or stock changes',
 {skip:!PGlite,timeout:60000},async()=>{
 const db=new PGlite();await db.waitReady;
 const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const admin=id(1),warehouse=id(2),video=id(3),lighting=id(4),viewer=id(5),unknown=id(6),unprofiled=id(7);
 const led=id(201),cable=id(202),unit=id(203),parent=id(204);
 try{
 await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;
 create table profiles(id uuid primary key,role text,department text);
 insert into profiles values('${admin}','admin','general'),('${warehouse}','warehouse_manager','general'),('${video}','head','video'),('${lighting}','head','lighting'),('${viewer}','viewer','video'),('${unknown}','unknown','video');
 create table equipment_lists(id uuid primary key,reference text,list_type text,status text,created_by uuid,shared_with uuid[] default '{}',event_name text,venue text,client_company text,destination_name text,purpose text,notes text,
   setup_date date,dismantling_date date,pickup_date date,return_date date);
 create table units(id uuid primary key,item_id uuid,status text,expiry_date date);
 create table matrix_models(id uuid primary key,total_qty int,maintenance_qty int,in_ksa_qty int,in_use_qty int);
 create table matrix_rows(id uuid primary key,item_id uuid,model_id uuid,qty int,total_qty int,available_qty int,maintenance_qty int,in_ksa_qty int,in_use_qty int);
 create table equipment_list_items(id uuid primary key,list_id uuid,inventory_record_type text,inventory_record_id uuid,requested_quantity int,approved_quantity int default 0,returned_ok_quantity int default 0,returned_maintenance_quantity int default 0,missing_quantity int default 0,metadata jsonb default '{}');
 insert into units values('${unit}','${parent}','available',null);
 insert into matrix_models values('${cable}',100,5,10,0);
 insert into matrix_rows values('${led}',null,'${parent}',800,null,770,20,0,10);
 insert into equipment_lists(id,reference,list_type,status,created_by,client_company,event_name,venue,notes,pickup_date,return_date,setup_date,dismantling_date) values
 ('${id(10)}','DH-PENDING','dry_hire','pending','${admin}','Eventum',null,null,'PRIVATE NOTE',(now() at time zone 'Asia/Dubai')::date+14,(now() at time zone 'Asia/Dubai')::date+18,null,null),
 ('${id(11)}','EV-PENDING','local_event','pending','${admin}',null,'Book Fair','Expo Sharjah','PRIVATE NOTE',null,null,(now() at time zone 'Asia/Dubai')::date+16,(now() at time zone 'Asia/Dubai')::date+20),
 ('${id(12)}','DH-DRAFT','dry_hire','draft','${admin}','Private Draft',null,null,'PRIVATE DRAFT',(now() at time zone 'Asia/Dubai')::date+14,(now() at time zone 'Asia/Dubai')::date+18,null,null),
 ('${id(13)}','EV-ACTIVE','local_event','active','${admin}',null,'Active Event','DWTC',null,null,null,(now() at time zone 'Asia/Dubai')::date,(now() at time zone 'Asia/Dubai')::date+1),
 ('${id(14)}','DH-CLOSED','dry_hire','closed','${admin}','Closed Hire',null,null,null,null,null,null,null),
 ('${id(15)}','DH-CANCELLED','dry_hire','cancelled','${admin}','Cancelled Hire',null,null,null,null,null,null,null),
 ('${id(16)}','MA-PENDING','maintenance','pending','${admin}',null,null,null,null,null,null,null,null),
 ('${id(17)}','TI-PENDING','transfer_in','pending','${admin}',null,null,null,null,null,null,null,null),
 ('${id(18)}','DH-PAST','dry_hire','pending','${admin}','Past Hire',null,null,null,(now() at time zone 'Asia/Dubai')::date-10,(now() at time zone 'Asia/Dubai')::date-9,null,null),
 ('${id(19)}','DH-OWN','dry_hire','draft','${video}','My Draft',null,null,null,(now() at time zone 'Asia/Dubai')::date+14,(now() at time zone 'Asia/Dubai')::date+20,null,null);
 insert into equipment_lists(id,reference,list_type,status,created_by,destination_name,purpose) values
 ('${id(20)}','TO-PENDING','transfer_out','pending','${admin}','KSA',null),
 ('${id(21)}','IU-PENDING','internal_use','pending','${admin}',null,'Studio');
 insert into equipment_list_items(id,list_id,inventory_record_type,inventory_record_id,requested_quantity,approved_quantity) values
 ('${id(100)}','${id(10)}','matrix_row','${led}',40,0),('${id(101)}','${id(10)}','unit','${unit}',1,0),('${id(102)}','${id(10)}','matrix_model','${cable}',20,0),
 ('${id(103)}','${id(11)}','matrix_row','${led}',8,0),('${id(104)}','${id(12)}','matrix_row','${led}',99,0),('${id(105)}','${id(13)}','matrix_row','${led}',10,10),
 ('${id(106)}','${id(14)}','matrix_row','${led}',9,9),('${id(107)}','${id(15)}','matrix_row','${led}',7,0),('${id(108)}','${id(16)}','matrix_row','${led}',6,0),
 ('${id(109)}','${id(17)}','matrix_row','${led}',5,0),('${id(110)}','${id(18)}','matrix_row','${led}',2,0),('${id(111)}','${id(20)}','matrix_model','${cable}',3,0),
 ('${id(112)}','${id(21)}','matrix_model','${cable}',2,0),('${id(113)}','${id(10)}','item','${id(999)}',100,0);
 `);
 const permissions=read('supabase/equipment-list-role-permissions.sql'),sharing=read('supabase/equipment-draft-sharing.sql');
 for(const name of ['hems_current_user_role','is_equipment_list_manager'])await db.exec(definition(permissions,name));
 for(const name of ['hems_can_view_equipment_list','hems_can_edit_equipment_list'])await db.exec(definition(sharing,name));
 await db.exec(`alter table equipment_lists enable row level security;alter table equipment_list_items enable row level security;
 create policy fixture_list_read on equipment_lists for select to authenticated using(public.hems_can_view_equipment_list(id));
 create policy fixture_line_read on equipment_list_items for select to authenticated using(public.hems_can_view_equipment_list(list_id));
 grant select on equipment_lists,equipment_list_items to authenticated;
 `);
 const dated=read('supabase/date-based-pending-reservations.sql'),active=read('supabase/dated-active-booking-availability.sql');
 for(const name of ['hems_reservation_period','hems_reservation_target_period','hems_pending_window_totals'])await db.exec(definition(dated,name));
 await db.exec(definition(active,'hems_planning_stock'));
 await db.exec(definition(read('supabase/reserved-labels-and-dates.sql'),'hems_pending_reservation_labels'));
 await db.exec(definition(active,'hems_dated_pending_reservations'));
 await db.exec('revoke all on function hems_pending_reservation_labels(daterange),hems_planning_stock(daterange,uuid,text,uuid),hems_pending_window_totals(daterange,uuid,text,uuid) from public,anon,authenticated;revoke all on function hems_dated_pending_reservations(uuid) from public,anon;grant execute on function hems_dated_pending_reservations(uuid) to authenticated;');
 const owner=uid=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid||'']);
 const rpc=async listId=>(await db.query('select public.hems_dated_pending_reservations($1) data',[listId||null])).rows[0].data;
 const baseline=async()=>({
  stock:(await db.query('select to_jsonb(r) data from matrix_rows r order by id')).rows,
  models:(await db.query('select to_jsonb(r) data from matrix_models r order by id')).rows,
  units:(await db.query('select to_jsonb(r) data from units r order by id')).rows,
  lists:(await db.query('select to_jsonb(r) data from equipment_lists r order by id')).rows,
  items:(await db.query('select to_jsonb(r) data from equipment_list_items r order by id')).rows,
  policies:(await db.query('select polname,polroles,pg_get_expr(polqual,polrelid) q from pg_policy order by polname')).rows,
  functions:(await db.query("select proname,pg_get_functiondef(oid) d,proacl::text acl from pg_proc where pronamespace='public'::regnamespace and proname<>'hems_pending_reservation_labels' order by proname")).rows,
 });
 await db.exec('set role authenticated');await owner(admin);const oldAdmin=await rpc();
 await owner(video);const oldHead=await rpc(),oldOwn=await rpc(id(19));
 assert.deepEqual(oldAdmin.rows,oldHead.rows,'reservation math was already global');
 assert.equal(oldHead.labels.rows.some(r=>r.list_id===id(10)),false,'reproduce missing future label for Video Head');
 assert.equal(oldAdmin.labels.rows.some(r=>r.list_id===id(10)),true);
 assert.equal((await db.query('select count(*)::int n from equipment_lists where id=$1',[id(10)])).rows[0].n,0);
 await db.exec('reset role');const before=await baseline();await db.exec(patch);assert.deepEqual(await baseline(),before);
 await db.exec(patch);assert.deepEqual(await baseline(),before,'safe to install twice');
 await db.exec('set role authenticated');await owner(admin);const common=await rpc();
 assert.deepEqual(common.rows,oldAdmin.rows);assert.deepEqual(common.planning,oldAdmin.planning);assert.deepEqual(common.period,oldAdmin.period);
 assert.deepEqual(common.labels,oldAdmin.labels,'Admin keeps exactly the same display');
 const ids=new Set(common.labels.rows.map(r=>r.list_id));assert.deepEqual([...ids].sort(),[id(10),id(11),id(20),id(21)].sort());
 assert.equal(common.labels.rows.find(r=>r.record_type==='matrix_row'&&r.list_id===id(10)).quantity,40);
 assert.equal(common.labels.rows.find(r=>r.list_id===id(11)).label,'Book Fair · Expo Sharjah');
 assert.equal(common.labels.hidden.length,0);
 assert.doesNotMatch(JSON.stringify(common.labels),/PRIVATE|notes|created_by|Private Draft|Active Event|Closed Hire|Cancelled Hire/);
 assert.deepEqual(Object.keys(common.labels.rows[0]).sort(),['record_type','record_id','parent_id','list_id','list_type','label','quantity','start_date','end_date'].sort());
 for(const actor of [warehouse,video,lighting,viewer]){
  await owner(actor);const seen=await rpc();assert.deepEqual(seen,common,'identical shared inventory badges for '+actor);
 }
 await owner(video);const nextOwn=await rpc(id(19));
 assert.deepEqual(nextOwn.planning,oldOwn.planning);assert.deepEqual(nextOwn.rows,oldOwn.rows);assert.deepEqual(nextOwn.period,oldOwn.period);
 assert.equal(nextOwn.planning.enabled,true);
 assert.equal((await db.query('select count(*)::int n from equipment_lists where id=$1',[id(10)])).rows[0].n,0,'Pending header remains private');
 assert.equal((await db.query('select count(*)::int n from equipment_list_items where list_id=$1',[id(10)])).rows[0].n,0,'Pending lines remain private');
 await assert.rejects(rpc(id(10)),/no longer available/,'other users cannot open the private context');
 await assert.rejects(db.query('select public.hems_pending_reservation_labels(daterange(current_date,current_date,\'[]\'))'),/permission denied/);
 assert.equal((await db.query('select public.hems_can_edit_equipment_list($1) allowed',[id(10)])).rows[0].allowed,false);
 for(const actor of [unknown,unprofiled,null]){await owner(actor);await assert.rejects(rpc(),/HEMS team account|Sign in/);}
 await db.exec('reset role;set role anon');await assert.rejects(rpc(),/permission denied/);await db.exec('reset role');
 // A locally customized helper is not silently overwritten.
 await db.exec("create or replace function public.hems_pending_reservation_labels(p_period daterange) returns jsonb language plpgsql volatile security definer set search_path='' as $$begin return '{\"custom\":true}'::jsonb;end;$$;");
 await assert.rejects(db.exec(patch),/missing or changed/);await db.exec('rollback');
 assert.match((await db.query("select prosrc from pg_proc where oid='hems_pending_reservation_labels(daterange)'::regprocedure")).rows[0].prosrc,/custom/);
 }finally{await db.close();}
});
