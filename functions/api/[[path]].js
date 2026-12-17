const STATES=['waiting','received','review','production','completed'];
const EDIT=['waiting','received','review'];
const FIELDS=['campaign','products','videos','arts','dates','notes'];
const MAX=40*1024*1024;
const BUCKET='viralize-briefing-private';
const MIMES=new Set(['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','video/mp4','video/quicktime','video/webm','video/mpeg','video/x-msvideo','video/x-m4v']);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const err=(status,message)=>{throw Object.assign(new Error(message),{status})};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
const clean=(x,max=4000)=>typeof x==='string'?x.trim().slice(0,max):'';
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const id=x=>{if(!UUID.test(x||''))err(400,'Identificador inválido.');return x};
const eq=x=>'eq.'+x;
const filePublic=f=>({id:f.id,brief_id:f.brief_id,name:f.name,mime:f.mime,size:f.size,created_at:f.created_at});
const clientPublic=c=>({id:c.id,name:c.name,logo:c.logo});
const one=rows=>rows?.[0]||null;
function validAnswers(body){
 const answers={};for(const f of FIELDS)answers[f]=clean(body.answers?.[f]);
 const links=Array.isArray(body.answers?.links)?body.answers.links.slice(0,30):[];
 answers.links=links.map(x=>clean(x,2048)).filter(Boolean);
 for(const link of answers.links){let u;try{u=new URL(link)}catch{err(400,'Informe links completos, começando com https:// ou http://.')}if(!['http:','https:'].includes(u.protocol))err(400,'Link inválido.');}
 return answers;
}
export async function onRequest({request,env}){
 try{
  const url=new URL(request.url), p=url.pathname.replace(/^\/api\/?/,'').split('/').filter(Boolean), method=request.method;
  if(!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY||!env.SUPABASE_SERVICE_ROLE_KEY||!env.ADMIN_EMAIL)err(503,'O sistema ainda precisa ser configurado pela Viralize.');
  if(!['GET','POST','PATCH','DELETE'].includes(method))err(405,'Método não permitido.');
  if(method!=='GET' && request.headers.get('origin') && request.headers.get('origin')!==url.origin)err(403,'Origem não permitida.');
  const base=env.SUPABASE_URL.replace(/\/$/,'');
  const service=env.SUPABASE_SERVICE_ROLE_KEY, anon=env.SUPABASE_ANON_KEY;
  async function upstream(path,{key=service,authorization=key.startsWith('sb_')?'':'Bearer '+key,headers={},...opt}={}){
   const r=await fetch(base+path,{...opt,headers:{apikey:key,'User-Agent':'ViralizeBriefing/1.1',...(authorization?{Authorization:authorization}:{}),...headers}});
   if(!r.ok){
    const info=await r.json().catch(()=>({}));
    if(info.code==='23505')err(409,'Este registro já existe.');
    if(r.status===401||r.status===403)err(401,'Acesso não autorizado ou sessão expirada.');
    if(r.status===413)err(413,'Arquivo acima do limite de tamanho.');
    console.error('Supabase error',r.status,info.code||info.error||'');
    err(502,'Não foi possível concluir esta operação. Tente novamente.');
   }
   return r;
  }
  const db=async(table,query={},method='GET',body)=>{
   const qs=new URLSearchParams(query);
   const r=await upstream('/rest/v1/'+table+'?'+qs,{method,headers:{'Content-Type':'application/json',Prefer:'return=representation'},...(body===undefined?{}:{body:JSON.stringify(body)})});
   return r.json();
  };
  const payload=async()=>{
   if(Number(request.headers.get('content-length')||0)>500000)err(413,'Dados muito grandes.');
   const raw=await request.text(); if(raw.length>500000)err(413,'Dados muito grandes.');
   try {return JSON.parse(raw)} catch {err(400,'Dados inválidos.')}
  };
  const authenticate=async()=>{
   const authorization=request.headers.get('authorization')||'';
   if(!authorization.startsWith('Bearer '))err(401,'Faça login para continuar.');
   const r=await upstream('/auth/v1/user',{key:anon,authorization});
   const user=await r.json();
   if(String(user.email||'').toLowerCase()!==env.ADMIN_EMAIL.trim().toLowerCase())err(403,'Conta sem acesso ao painel.');
   return user;
  };
  const findClient=async(clientId)=>one(await db('vb_clients',{id:eq(id(clientId)),select:'*'}));
  const findBrief=async(briefId,clientId)=>{
   const b=one(await db('vb_briefs',{id:eq(id(briefId)),...(clientId?{client_id:eq(clientId)}:{}),select:'*'}));
   if(!b)err(404,'Briefing não encontrado.');return b;
  };
  const detail=async(b)=>{
   const [comments,files]=await Promise.all([db('vb_comments',{brief_id:eq(b.id),order:'created_at.asc',select:'*'}),db('vb_files',{brief_id:eq(b.id),order:'created_at.asc',select:'*'})]);
   return {...b,comments,files:files.map(filePublic)};
  };
  const storagePath=path=>'/storage/v1/object/'+BUCKET+'/'+path.split('/').map(encodeURIComponent).join('/');
  const deleteObjects=async(paths)=>{
   let ok=true;
   for(let offset=0;offset<paths.length;offset+=100){
    try{await upstream('/storage/v1/object/'+BUCKET,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:paths.slice(offset,offset+100)})})}
    catch(e){ok=false;console.error('Storage cleanup failed',e.status||500);}
   }
   return ok;
  };
  const deleteObject=path=>deleteObjects([path]);
  const deleteRecord=async(rpc,params)=>{
   const result=await db('rpc/'+rpc,{},'POST',params);
   if(!result?.deleted)err(404,'Registro não encontrado ou já excluído.');
   const paths=Array.isArray(result.paths)?result.paths:[];
   const cleanup_ok=await deleteObjects(paths);
   return json({ok:true,cleanup_ok});
  };
  const download=async(b,fileId)=>{
   const f=one(await db('vb_files',{id:eq(id(fileId)),brief_id:eq(b.id),select:'*'}));
   if(!f)err(404,'Arquivo não encontrado.');
   const r=await upstream('/storage/v1/object/authenticated/'+BUCKET+'/'+f.object_path.split('/').map(encodeURIComponent).join('/'));
   return new Response(r.body,{headers:{'Content-Type':f.mime,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(f.name),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  };
  if(p[0]==='auth'&&p[1]==='login'&&method==='POST'){
   const b=await payload();const email=clean(b.email,255).toLowerCase();const password=String(b.password||'');
   if(email!==env.ADMIN_EMAIL.trim().toLowerCase()||!password||password.length>1024)err(401,'E-mail ou senha inválidos.');
   try {
    const r=await upstream('/auth/v1/token?grant_type=password',{key:anon,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
    const d=await r.json();return json({access_token:d.access_token,refresh_token:d.refresh_token,expires_in:d.expires_in});
   }catch{err(401,'E-mail ou senha inválidos.')}
  }
  if(p[0]==='auth'&&p[1]==='refresh'&&method==='POST'){
   const b=await payload();
   const r=await upstream('/auth/v1/token?grant_type=refresh_token',{key:anon,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refresh_token:clean(b.refresh_token,4096)})});
   const d=await r.json();if(d.user?.email?.toLowerCase()!==env.ADMIN_EMAIL.trim().toLowerCase())err(403,'Conta sem acesso.');
   return json({access_token:d.access_token,refresh_token:d.refresh_token,expires_in:d.expires_in});
  }
  if(p[0]==='admin'){
   await authenticate();
   if(p[1]==='overview'&&method==='GET'){
    // Retrieve pages to avoid PostgREST's default 1000-row ceiling.
    const all=async(table,query)=>{let rows=[],offset=0;while(true){let page=await db(table,{...query,limit:'500',offset:String(offset)});rows.push(...page);if(page.length<500)break;offset+=500;}return rows;};
    const [clients,briefs]=await Promise.all([all('vb_clients',{select:'*',order:'name.asc,id.asc'}),all('vb_briefs',{select:'id,client_id,month,status,submitted_at,updated_at,created_at,delegated',order:'month.desc,created_at.desc,id.desc'})]);
    return json({clients,briefs});
   }
   if(p[1]==='files'&&p.length===2&&method==='GET'){
    const rows=[];let offset=0;while(true){const page=await db('vb_files',{select:'*',order:'created_at.desc,id.desc',limit:'500',offset:String(offset)});rows.push(...page.map(filePublic));if(page.length<500)break;offset+=500;}
    return json(rows);
   }
   if(p[1]==='clients'&&p.length===2&&method==='POST'){
    const b=await payload(),name=clean(b.name,120),logo=clean(b.logo,280000);if(!name)err(400,'Informe o nome da empresa.');
    if(logo&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo))err(400,'Logo inválida.');
    return json(one(await db('vb_clients',{select:'*'},'POST',{name,logo,token:token()})),201);
   }
   if(p[1]==='clients'&&p[2]){
    const c=await findClient(p[2]);if(!c)err(404,'Cliente não encontrado.');
    if(method==='DELETE'&&p.length===3)return await deleteRecord('vb_admin_delete_client',{p_client:c.id});
    if(method==='POST'&&p[3]==='rotate')return json(one(await db('vb_clients',{id:eq(c.id),select:'*'},'PATCH',{token:token()})));
    if(method==='PATCH'&&p.length===3){
     const b=await payload(),name=clean(b.name,120),logo=clean(b.logo,280000);if(!name)err(400,'Informe o nome da empresa.');
     if(logo&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo))err(400,'Logo inválida.');
     return json(one(await db('vb_clients',{id:eq(c.id),select:'*'},'PATCH',{name,logo})));
    }
   }
   if(p[1]==='briefs'&&p.length===2&&method==='POST'){
    const b=await payload(),month=clean(b.month,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))err(400,'Selecione o mês.');
    if(!await findClient(b.client_id))err(404,'Cliente não encontrado.');
    return json(one(await db('vb_briefs',{select:'*'},'POST',{client_id:b.client_id,month})),201);
   }
   if(p[1]==='briefs'&&p[2]){
    const b=await findBrief(p[2]);
    if(p.length===3&&method==='GET')return json(await detail(b));
    if(p.length===3&&method==='DELETE')return await deleteRecord('vb_admin_delete_brief',{p_brief:b.id});
    if(p.length===3&&method==='PATCH'){
     const body=await payload(),month=clean(body.month,7);
     if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))err(400,'Selecione um mês válido.');
     const answers=validAnswers(body),delegated=body.delegated===true;
     const result=await db('vb_briefs',{id:eq(b.id),select:'*'},'PATCH',{month,answers,delegated,updated_at:new Date().toISOString()});
     if(!result.length)err(404,'Briefing não encontrado.');
     return json(one(result));
    }
    if(p[3]==='status'&&method==='PATCH'){
     const body=await payload();if(!STATES.includes(body.status))err(400,'Status inválido.');
     if(!b.submitted_at&&body.status!=='waiting')err(409,'O cliente ainda não enviou o briefing.');
     if(b.submitted_at&&body.status==='waiting')err(409,'O briefing já foi enviado. Utilize Em análise para reabrir.');
     return json(one(await db('vb_briefs',{id:eq(b.id),select:'*'},'PATCH',{status:body.status,updated_at:new Date().toISOString()})));
    }
    if(p[3]==='comments'&&method==='POST'){
     const body=await payload(),message=clean(body.body);if(!message)err(400,'Digite um comentário.');
     return json(one(await db('vb_comments',{select:'*'},'POST',{brief_id:b.id,body:message})),201);
    }
    if(p[3]==='files'&&p[4]&&method==='GET')return await download(b,p[4]);
   }
  }
  if(p[0]==='client'){
   const t=request.headers.get('x-client-token')||'';if(!/^[a-f0-9]{64}$/.test(t))err(404,'Link inválido ou revogado.');
   const c=one(await db('vb_clients',{token:eq(t),select:'*'}));if(!c)err(404,'Link inválido ou revogado.');
   if(p[1]==='overview'&&method==='GET'){
    const briefs=await db('vb_briefs',{client_id:eq(c.id),select:'id,month,status,submitted_at,updated_at,created_at,delegated',order:'month.desc'});
    return json({client:clientPublic(c),briefs});
   }
   if(p[1]==='briefs'&&p[2]){
    const b=await findBrief(p[2],c.id);
    if(p.length===3&&method==='GET')return json(await detail(b));
    if(p[3]==='files'&&p[4]&&method==='GET')return await download(b,p[4]);
    if(!EDIT.includes(b.status))err(409,'O briefing está em produção ou finalizado. Solicite a reabertura à equipe.');
    if(p.length===3&&method==='PATCH'){
     const body=await payload(),answers=validAnswers(body);
     const delegated=body.delegated===true;
     const result=await db('vb_briefs',{id:eq(b.id),client_id:eq(c.id),status:'in.(waiting,received,review)',select:'*'},'PATCH',{answers,delegated,status:'received',submitted_at:b.submitted_at||new Date().toISOString(),updated_at:new Date().toISOString()});
     if(!result.length)err(409,'O briefing foi bloqueado. Atualize a página.');
     return json(one(result));
    }
    if(p[3]==='files'&&p.length===4&&method==='POST'){
     const declared=Number(request.headers.get('content-length')||0);
     if(declared>MAX+1000000)err(413,'O limite é 40 MB por arquivo.');
     const form=await request.formData(),file=form.get('file');
     if(!file||typeof file==='string'||!file.size||file.size>MAX)err(400,'Selecione um arquivo de até 40 MB.');
     const mime=file.type.toLowerCase();if(!MIMES.has(mime))err(400,'Envie uma foto ou um vídeo compatível.');
     const name=clean(file.name,220)||'arquivo',path=c.id+'/'+b.id+'/'+crypto.randomUUID();
     await upstream(storagePath(path),{method:'POST',headers:{'Content-Type':mime,'x-upsert':'false'},body:file});
     let rows;try{rows=await db('rpc/vb_add_file',{},'POST',{p_brief:b.id,p_name:name,p_path:path,p_mime:mime,p_size:file.size});}catch(e){await deleteObject(path);throw e;}
     if(!rows.length){await deleteObject(path);err(409,'O briefing foi bloqueado durante o envio.');}
     return json(filePublic(rows[0]),201);
    }
    if(p[3]==='files'&&p[4]&&method==='DELETE'){
     const rows=await db('rpc/vb_remove_file',{},'POST',{p_file:id(p[4]),p_brief:b.id});
     if(!rows.length)err(409,'Arquivo indisponível ou briefing bloqueado.');
     await deleteObject(rows[0].object_path);return json({ok:true});
    }
   }
  }
  err(404,'Operação não encontrada.');
 }catch(e){if(!e.status)console.error('API error',e.name||'Error');return json({error:e.status?e.message:'O sistema encontrou um erro. Tente novamente.'},e.status||500);}
}
