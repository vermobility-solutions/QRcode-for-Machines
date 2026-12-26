import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const require=createRequire(import.meta.url);
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{StaticRouter}=require('react-router-dom/server');
const result=await build({entryPoints:[fileURLToPath(new URL('../../client/src/BusinessDashboard.jsx',import.meta.url))],bundle:true,platform:'node',format:'cjs',write:false,jsx:'automatic',external:['react','react-dom','react-router-dom','lucide-react'],loader:{'.css':'empty'},define:{'import.meta.env':'{}'},logLevel:'silent'});
const filename=resolve(dirname(fileURLToPath(import.meta.url)),'../../client/src/dashboard-test.cjs');const compiled=new Module(filename);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(dirname(filename));compiled._compile(result.outputFiles[0].text,filename);
const render=(component,props)=>renderToStaticMarkup(React.createElement(StaticRouter,{location:'/admin'},React.createElement(component,props)));
test('main dashboard includes business reporting without exposing financial cards to service staff',()=>{
  const admin=render(compiled.exports.BusinessDashboard,{user:{name:'Admin',role:'admin'},range:{from:'2026-06-01',to:'2026-06-30'}});
  for(const label of ['Business overview','New service requests','Installation requests','Revenue by salesperson','Confirmed revenue','Machine overview','Service pipeline'])assert.ok(admin.includes(label),label);
  const staff=render(compiled.exports.BusinessDashboard,{user:{name:'Service',role:'service'},range:{from:'2026-06-01',to:'2026-06-30'}});assert.ok(!staff.includes('Installation requests'));assert.ok(!staff.includes('Revenue by salesperson'));assert.ok(!staff.includes('Confirmed revenue'));assert.ok(!staff.includes('Approved expenses'));
});
test('service dashboard stays focused on the work queue and omits financial charts and fleet analytics',()=>{
  const html=render(compiled.exports.ServiceDashboard,{user:{name:'Service',role:'service'}});
  for(const label of ['Service desk','Awaiting assignment','Needs attention','Manage tickets'])assert.ok(html.includes(label),label);
  for(const label of ['Revenue by salesperson','Confirmed revenue','Machine overview','Service pipeline','Business activity','Company QR sticker'])assert.ok(!html.includes(label),label);
});
test('installation inbox shows only the newest request until expanded',()=>{
  const items=[
    {_id:'latest',reference:'IR-LATEST',customerName:'Latest customer',mobile:'1234567890',lines:[{productType:'Aligner',quantity:1}],createdAt:'2026-12-26'},
    {_id:'older',reference:'IR-OLDER',customerName:'Older customer',mobile:'1234567890',lines:[{productType:'Lift',quantity:1}],createdAt:'2026-12-07'}
  ];
  const html=render(compiled.exports.InstallationQueue,{items,total:2});
  assert.ok(html.includes('Latest customer'));
  assert.ok(!html.includes('Older customer'));
  assert.ok(html.includes('View all 2 requests'));
});
