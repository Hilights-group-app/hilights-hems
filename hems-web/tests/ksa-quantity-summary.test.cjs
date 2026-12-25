const {test}=require('node:test'),assert=require('node:assert/strict');
const {loader}=require('./helpers/assistant-harness.cjs');
const jsx=(type,props)=>({type,props});
const load=loader({'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/useCompanyInventoryTotals':{useCompanyInventoryTotals:()=>undefined}});
function text(n){if(Array.isArray(n))return n.map(text).join(' ');if(n&&typeof n==='object')return text(n.props?.children);return String(n??'');}
const Summary=load('components/InventoryQuantitySummary.tsx');
test('peer-stock badges stay absent for every quantity and unit',()=>{for(const quantity of [0,50,100.25]){assert.equal(Summary.KsaQuantityStat({quantity,unit:'sqm'}),null);assert.equal(load('components/KsaStockLink.tsx').default({quantity}),null);}});
test('local summary retains maintenance, expired and SQM without a peer column',()=>{const result=Summary.default({total:30,available:20,maintenance:5,expired:5,failed:true,inKsa:100,unit:'sqm'});assert.match(text(result).replace(/\s+/g," "),/Total Qty: 30 sqm/);assert.match(text(result).replace(/\s+/g," "),/Available Qty: 20 sqm/);assert.match(text(result).replace(/\s+/g," "),/Failed/);assert.match(text(result).replace(/\s+/g," "),/Expired/);assert.doesNotMatch(text(result).replace(/\s+/g," "),/In KSA|In UAE|130/);assert.equal(result.props.children[0].props.style.gridTemplateColumns,'repeat(4, minmax(0, 1fr))');});
