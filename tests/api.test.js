import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/[[path]].js';
const C='11111111-1111-4111-8111-111111111111',D='22222222-2222-4222-8222-222222222222',B='33333333-3333-4333-8333-333333333333',T='a'.repeat(64),E='b'.repeat(64);
const env={SUPABASE_URL:'https://mock.supabase.co',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'secret',ADMIN_EMAIL:'admin@example.com'};
const j=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
async function call(path,{method='GET',body,headers={},config=env}={}){let request=new Request('https://briefing.example/api/'+path,{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});let response=await onRequest({request,env:config});return [response.status,await response.json()]}
test('API validates tenant boundaries, edit lock, admin authentication and sharing',async()=>{
 let client={id:C,token:T,name:'Empresa A',logo:''},other={id:D,token:E,name:'Empresa B',logo:''};
 let brief={id:B,client_id:C,month:'2027-01',status:'waiting',answers:{},delegated:false,submitted_at:null,updated_at:new Date().toISOString()};
 const orig=globalThis.fetch;
 let calls=[];
 globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input),path=u.pathname,query=u.searchParams,method=opts.method||'GET';calls.push({path,query,method,headers:opts.headers});
  if(path==='/auth/v1/user')return opts.headers.Authorization==='Bearer authorized'?j({email:'admin@example.com'}):opts.headers.Authorization==='Bearer wrong-account'?j({email:'wrong@example.com'}):j({},401);
  if(path==='/rest/v1/vb_clients'){
   let rows=[client,other].filter(x=>(!query.has('token')||query.get('token')==='eq.'+x.token)&&(!query.has('id')||query.get('id')==='eq.'+x.id));
   if(method==='PATCH'){Object.assign(rows[0],JSON.parse(opts.body));return j(rows)}return j(rows);
  }
  if(path==='/rest/v1/vb_briefs'){
   let rows=[brief].filter(x=>(!query.has('client_id')||query.get('client_id')==='eq.'+x.client_id)&&(!query.has('id')||query.get('id')==='eq.'+x.id));
   if(method==='PATCH'){if(query.has('status')&&!['waiting','received','review'].includes(brief.status))return j([]);rows.forEach(x=>Object.assign(x,JSON.parse(opts.body)));}return j(rows);
  }
  if(path==='/rest/v1/vb_files'||path==='/rest/v1/vb_comments')return j([]);
  throw new Error('Unexpected '+path);
 };
 try{
  assert.equal((await call('admin/overview'))[0],401);
  assert.equal((await call('admin/overview',{headers:{Authorization:'Bearer wrong-account'}}))[0],403);
  assert.equal((await call('admin/overview',{headers:{Authorization:'Bearer authorized'}}))[0],200);
  assert.equal((await call('client/overview',{headers:{'x-client-token':'x'}}))[0],404);
  const [ok,overview]=await call('client/overview',{headers:{'x-client-token':T}});assert.equal(ok,200);assert.equal(overview.client.token,undefined);assert.equal(overview.briefs.length,1);
  assert.equal((await call('client/briefs/'+B,{headers:{'x-client-token':E}}))[0],404);
  assert.equal((await call('client/briefs/'+B,{headers:{'x-client-token':T}}))[0],200);
  assert.equal((await call('client/briefs/'+B,{method:'PATCH',headers:{'x-client-token':T},body:{answers:{links:['javascript:alert(1)']}}}))[0],400);
  const [saved,result]=await call('client/briefs/'+B,{method:'PATCH',headers:{'x-client-token':T},body:{answers:{campaign:'Promoção',links:['https://example.com']},delegated:false}});
  assert.equal(saved,200);assert.equal(result.status,'received');assert.equal(result.answers.campaign,'Promoção');
  assert.equal((await call('admin/briefs/'+B+'/status',{method:'PATCH',headers:{Authorization:'Bearer authorized'},body:{status:'production'}}))[0],200);
  assert.equal((await call('client/briefs/'+B,{method:'PATCH',headers:{'x-client-token':T},body:{answers:{campaign:'Alteração'}}}))[0],409);
  assert.equal((await call('admin/briefs/'+B+'/status',{method:'PATCH',headers:{Authorization:'Bearer authorized'},body:{status:'review'}}))[0],200);
  assert.equal((await call('client/briefs/'+B,{method:'PATCH',headers:{'x-client-token':T},body:{answers:{},delegated:true}}))[0],200);
  assert.equal((await call('admin/clients/'+C+'/rotate',{method:'POST',headers:{Authorization:'Bearer authorized'}}))[0],200);
  assert.equal((await call('client/overview',{headers:{'x-client-token':T}}))[0],404);
  assert.equal((await call('client/overview',{headers:{'x-client-token':client.token}}))[0],200);
  assert.equal((await call('admin/files',{headers:{Authorization:'Bearer authorized'}}))[0],200);
  assert.equal((await call('admin/overview',{config:{}}))[0],503);
  assert.ok(calls.filter(x=>x.path.startsWith('/rest/')).every(x=>x.headers.apikey==='secret'));
 }finally{globalThis.fetch=orig}
});

test('Admin v1.1: updates content and month, deletes with scoped RPC and private storage cleanup',async()=>{
 const modern={...env,SUPABASE_ANON_KEY:'sb_publishable_mock',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_mock'};
 let c={id:C,name:'Empresa A',logo:'',token:T};
 let b={id:B,client_id:C,month:'2027-01',status:'production',answers:{campaign:'Original'},delegated:false,submitted_at:'2027-01-01T00:00:00Z'};
 let removed=[];const old=globalThis.fetch;
 globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input),path=u.pathname,query=u.searchParams,method=opts.method||'GET',data=()=>JSON.parse(opts.body||'{}');
  if(path==='/auth/v1/user'){
   assert.equal(opts.headers.apikey,'sb_publishable_mock');
   return opts.headers.Authorization==='Bearer authorized'?j({email:'admin@example.com'}):j({email:'other@example.com'});
  }
  if(path.startsWith('/rest/')||path.startsWith('/storage/')){
   assert.equal(opts.headers.apikey,'sb_secret_mock');
   assert.equal(opts.headers.Authorization,undefined);
  }
  if(path==='/rest/v1/vb_clients'){
   if(!c)return j([]);
   if(query.has('token')&&query.get('token')!=='eq.'+T)return j([]);
   if(method==='PATCH'){Object.assign(c,data());return j([c]);}
   return j([c]);
  }
  if(path==='/rest/v1/vb_briefs'){
   if(!b)return j([]);
   if(method==='PATCH'){Object.assign(b,data());return j([b]);}
   return j([b]);
  }
  if(path==='/rest/v1/rpc/vb_admin_delete_brief'){
   assert.equal(data().p_brief,B);b=null;return j({deleted:true,paths:['client/brief/photo']});
  }
  if(path==='/rest/v1/rpc/vb_admin_delete_client'){
   assert.equal(data().p_client,C);c=null;b=null;return j({deleted:true,paths:['client/brief/movie']});
  }
  if(path==='/storage/v1/object/viralize-briefing-private'){
   assert.equal(method,'DELETE');removed.push(...data().prefixes);return j([]);
  }
  throw new Error('Unexpected '+path);
 };
 const auth={Authorization:'Bearer authorized'};
 try{
  assert.equal((await call('admin/clients/'+C,{method:'PATCH',headers:auth,body:{name:'Editada',logo:''},config:modern}))[0],200);
  assert.equal(c.name,'Editada');assert.equal(c.token,T);
  const data={month:'2027-02',answers:{campaign:'Editada',links:['https://example.com']},delegated:true};
  assert.equal((await call('admin/briefs/'+B,{method:'PATCH',headers:auth,body:data,config:modern}))[0],200);
  assert.equal(b.month,'2027-02');assert.equal(b.answers.campaign,'Editada');assert.equal(b.status,'production');assert.equal(b.submitted_at,'2027-01-01T00:00:00Z');
  assert.equal((await call('admin/briefs/'+B,{method:'DELETE',headers:{'x-client-token':T},config:modern}))[0],401);
  assert.equal((await call('client/briefs/'+B,{method:'DELETE',headers:{'x-client-token':T},config:modern}))[0],409);
  assert.ok(b);
  assert.equal((await call('admin/briefs/'+B,{method:'DELETE',headers:auth,config:modern}))[0],200);
  assert.equal(b,null);assert.ok(c);assert.deepEqual(removed,['client/brief/photo']);
  assert.equal((await call('admin/clients/'+C,{method:'DELETE',headers:auth,config:modern}))[0],200);
  assert.equal(c,null);assert.deepEqual(removed,['client/brief/photo','client/brief/movie']);
  assert.equal((await call('client/overview',{headers:{'x-client-token':T},config:modern}))[0],404);
 }finally{globalThis.fetch=old;}
});
