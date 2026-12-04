const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('phone breakpoint uses an SSR-safe external store and cleans up its only media listener',()=>{
 const code=ts.transpileModule(read('lib/usePhoneCalendar.ts'),{compilerOptions:{module:1,target:9}}).outputText,exports={};
 let query,listener,cleaned=0,store;const media={matches:true,addEventListener(event,fn){assert.equal(event,'change');listener=fn;},removeEventListener(event,fn){assert.equal(event,'change');assert.equal(fn,listener);cleaned++;}};
 const imports={react:{useSyncExternalStore(subscribe,snapshot,server){store={subscribe,snapshot,server};return snapshot();}}};
 new Function('require','exports','window',code)(name=>imports[name],exports,{matchMedia(value){query=value;return media;}});
 assert.equal(exports.usePhoneCalendar(),true);assert.match(query,/max-width: 767px/);assert.match(query,/pointer: coarse/);assert.equal(store.server(),false);
 const dispose=store.subscribe(()=>{});assert.equal(typeof listener,'function');media.matches=false;assert.equal(store.snapshot(),false);dispose();assert.equal(cleaned,1);
});
test('phone now shares the month grid instead of mounting the legacy 15-date timeline',()=>{
 const css=read('components/EventSchedule.module.css'),view=read('components/EventScheduleClient.tsx');
 assert.match(css,/\[data-phone-overview="true"\] \.laneTable[^}]*100cqw[^}]*\/15/);
 assert.match(css,/\.laneTable[^}]*--event-day-width: 72px/);
 assert.match(css,/\[data-phone-overview="true"\] \.lanePhase > span[^}]*display: none/);
 assert.match(view,/data-schedule-view="month"/);assert.match(view,/<CalendarMonthGrid/);
 assert.doesNotMatch(view,/<CalendarEventLanes|phoneStart|phoneReset|Next 15 days|setView|activeView/);
 assert.doesNotMatch(read('lib/usePhoneCalendar.ts'),/\.from\(|\.rpc\(|\.channel\(|localStorage|setInterval/);
});
