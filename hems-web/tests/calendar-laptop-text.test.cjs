const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const css=fs.readFileSync(path.join(__dirname,'../components/EventSchedule.module.css'),'utf8');

function blockAt(text,start){
 const open=text.indexOf('{',start);assert.ok(open>=0);
 let depth=1,end=open+1;
 while(depth&&end<text.length){if(text[end]==='{')depth++;else if(text[end]==='}')depth--;end++;}
 assert.equal(depth,0,'CSS block closes');return text.slice(open+1,end-1);
}
const at=css.indexOf('@media (min-width: 1280px)');
assert.ok(at>=0,'matches the app desktop breakpoint');
const laptop=blockAt(css,at);
const rules=[...laptop.matchAll(/([^{}]+)\{([^{}]+)\}/g)];

test('smaller text is scoped to the laptop month grid, not the iPhone or sidebars',()=>{
 assert.equal(rules.length,3);
 for(const [,selectors]of rules)for(const selector of selectors.split(',')){
  assert.match(selector.trim(),/^\.page:not\(\[data-phone-calendar="true"\]\) \.monthGrid \.(spanningBar (strong|small)|more|weekdays|dayNumber)$/);
 }
 assert.doesNotMatch(laptop,/\.panel|\.drawer|\.header|\.toolbar|\.field|\.upcomingItem/);
});
test('laptop titles are slightly smaller and lighter; secondary times remain legible',()=>{
 const rule=target=>rules.find(([,selectors])=>selectors.trim().split(',').some(selector=>selector.trim().endsWith(target)))?.[2]||assert.fail(target);
 assert.match(rule('.spanningBar strong'),/font-size:\s*\.5625rem;/);
 assert.match(rule('.spanningBar strong'),/font-weight:\s*600;/);
 for(const target of ['.spanningBar small','.more'])assert.match(rule(target),/font-size:\s*\.5rem;/);
 for(const target of ['.weekdays','.dayNumber'])assert.match(rule(target),/font-size:\s*\.625rem;/);
});
test('typography patch cannot resize the grid, add scroll, hide labels or shrink click targets',()=>{
 for(const [, ,body]of rules){
  const properties=body.split(';').map(value=>value.trim()).filter(Boolean).map(value=>value.split(':')[0]);
  assert.ok(properties.every(name=>['font-size','font-weight'].includes(name)));
 }
 assert.doesNotMatch(laptop,/overflow|display|line-height|padding|margin|height|width|grid-template|pointer-events|visibility/);
});
test('phone adaptive text stays unchanged and outside the laptop override',()=>{
 const phone=css.slice(css.indexOf('/* Phone Month stays inside'));
 assert.match(phone,/font-size: clamp\(7px,calc\(27cqh \/ var\(--calendar-lanes\)\),10px\)/);
 assert.match(phone,/font-size: clamp\(6px,calc\(22cqh \/ var\(--calendar-lanes\)\),9px\)/);
 assert.match(phone,/grid-template-rows: repeat\(var\(--calendar-weeks\),minmax\(0,1fr\)\)/);
 assert.ok(css.indexOf('/* Phone Month stays inside')>at);
});
