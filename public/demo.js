(() => {
 const params=new URLSearchParams(location.search);
 if(!params.has('demo')&&location.protocol!=='file:')return;
 const key='viralize-briefing-demo-v1',blobs=new Map(),uid=()=>crypto.randomUUID?.()||'demo-'+Math.random().toString(36).slice(2),now=()=>new Date().toISOString();
 const month=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',timeZone:'America/Fortaleza'}).format(new Date());
 function seed(){
  const m=month(),past=new Date(m+'-01T12:00:00Z');past.setUTCMonth(past.getUTCMonth()-1);let prev=past.toISOString().slice(0,7);
  const names=['MJ Ferragens','Phone Store','Ótica Providence','EJA Ceará','Nikong Sushi','Clínica Linus'];
  const clients=names.map((name,i)=>({id:'demo-client-'+i,name,logo:'',token:'demo-client-'+i,created_at:now()}));
  const briefs=clients.slice(0,5).map((c,i)=>({id:'demo-brief-'+i,client_id:c.id,month:m,status:['received','production','waiting','review','waiting'][i],delegated:false,answers:{campaign:i===0?'Promoção de ferramentas para reformas de fim de ano.':'',products:i===0?'Furadeiras, maletas e ferramentas manuais.':'',videos:i===0?'Vídeo mostrando os produtos da loja e dicas rápidas.':'',arts:i===0?'Artes de produtos e mensagens de quarta-feira.':'',dates:'',notes:'',links:[]},submitted_at:[0,1,3].includes(i)?now():null,updated_at:now(),created_at:now(),comments:i===0?[{id:'demo-comment-1',body:'Recebemos suas ideias! Vamos separar os temas para a produção.',created_at:now()}]:[],files:[]}));
  briefs.push({id:'demo-history',client_id:clients[0].id,month:prev,status:'completed',delegated:true,answers:{},submitted_at:now(),updated_at:now(),created_at:now(),comments:[],files:[]});
  return {clients,briefs};
 }
 let data;try{data=JSON.parse(localStorage.getItem(key))||seed()}catch{data=seed()}
 function save(){try{localStorage.setItem(key,JSON.stringify(data))}catch{}}
 window.resetDemo=()=>{data=seed();save();blobs.clear();};
 const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
 const clone=x=>JSON.parse(JSON.stringify(x));
 const summary=({answers,comments,files,...s})=>s;
 window.demoApi=async function(path,{method='GET',body,clientToken,raw=false}={}){
  try{const latest=JSON.parse(localStorage.getItem(key));if(latest)data=latest}catch{}
  const parts=path.split('/').filter(Boolean);
  if(parts[0]==='auth')return {access_token:'demo',refresh_token:'demo',expires_in:3600};
  let c,b;
  if(parts[0]==='client'){
   c=data.clients.find(x=>x.token===clientToken);if(!c)fail('Link inválido ou revogado.',404);
   if(parts[1]==='overview')return clone({client:{id:c.id,name:c.name,logo:c.logo},briefs:data.briefs.filter(x=>x.client_id===c.id).map(summary).sort((a,b)=>b.month.localeCompare(a.month))});
  }
  if(parts[0]==='admin'&&parts[1]==='overview')return clone({clients:data.clients,briefs:data.briefs.map(summary)});
  if(parts[0]==='admin'&&parts[1]==='files')return clone(data.briefs.flatMap(x=>x.files.map(f=>({...f,brief_id:x.id}))));
  if(parts[0]==='admin'&&parts[1]==='clients'){
   if(method==='POST'&&!parts[2]){c={id:uid(),name:body.name,logo:body.logo||'',token:uid(),created_at:now()};data.clients.push(c);save();return clone(c)}
   c=data.clients.find(x=>x.id===parts[2]);if(!c)fail('Cliente não encontrado.',404);
   if(parts[3]==='rotate'){c.token=uid();save();return clone(c)}
   if(method==='PATCH'){c.name=body.name;c.logo=body.logo||'';save();return clone(c)}
   if(method==='DELETE'&&parts.length===3){for(const b of data.briefs.filter(x=>x.client_id===c.id))for(const f of b.files)blobs.delete(f.id);data.briefs=data.briefs.filter(x=>x.client_id!==c.id);data.clients=data.clients.filter(x=>x.id!==c.id);save();return {ok:true,cleanup_ok:true}}
  }
  if(parts[1]==='briefs'){
   if(parts[0]==='admin'&&method==='POST'&&!parts[2]){
    if(data.briefs.some(x=>x.client_id===body.client_id&&x.month===body.month))fail('Já existe um briefing para este mês.',409);
    b={id:uid(),...body,status:'waiting',answers:{},delegated:false,submitted_at:null,updated_at:now(),created_at:now(),comments:[],files:[]};data.briefs.push(b);save();return clone(b);
   }
   b=data.briefs.find(x=>x.id===parts[2]&&(!c||x.client_id===c.id));if(!b)fail('Briefing não encontrado.',404);
   if(method==='GET'&&parts.length===3)return clone(b);
   if(parts[3]==='files'&&parts[4]&&method==='GET'){const file=blobs.get(parts[4]);if(!file)fail('Arquivo de demonstração indisponível após recarregar. Adicione outro arquivo para testar.',404);return file}
   if(parts[0]==='admin'){
    if(method==='DELETE'&&parts.length===3){for(const f of b.files)blobs.delete(f.id);data.briefs=data.briefs.filter(x=>x.id!==b.id);save();return {ok:true,cleanup_ok:true}}
    if(method==='PATCH'&&parts.length===3){
     if(data.briefs.some(x=>x.id!==b.id&&x.client_id===b.client_id&&x.month===body.month))fail('Já existe um briefing para este mês.',409);
     for(const link of body.answers?.links||[]){try{if(!['http:','https:'].includes(new URL(link).protocol))throw 0}catch{fail('Informe links completos (https://).')}}
     Object.assign(b,{month:body.month,answers:body.answers,delegated:body.delegated,updated_at:now()});save();return clone(b);
    }
    if(parts[3]==='status'){if(!b.submitted_at&&body.status!=='waiting')fail('O cliente ainda não enviou.');b.status=body.status;b.updated_at=now();save();return clone(b)}
    if(parts[3]==='comments'){const comment={id:uid(),body:body.body,created_at:now()};b.comments.push(comment);save();return clone(comment)}
   }else{
    if(['production','completed'].includes(b.status))fail('Briefing bloqueado.',409);
    if(method==='PATCH'&&parts.length===3){for(const link of body.answers.links||[]){try{if(!['http:','https:'].includes(new URL(link).protocol))throw 0}catch{fail('Informe links completos (https://).')}}Object.assign(b,body,{status:'received',submitted_at:b.submitted_at||now(),updated_at:now()});save();return clone(b)}
    if(parts[3]==='files'&&method==='POST'){const file=body.get('file');if(file.size>40*1024*1024||!/^image\/|^video\//.test(file.type))fail('Envie foto ou vídeo de até 40 MB.');const f={id:uid(),brief_id:b.id,name:file.name,mime:file.type,size:file.size,created_at:now()};blobs.set(f.id,file);b.files.push(f);save();return clone(f)}
    if(parts[3]==='files'&&method==='DELETE'){b.files=b.files.filter(x=>x.id!==parts[4]);blobs.delete(parts[4]);save();return {ok:true}}
   }
  }
  fail('Operação não encontrada.',404);
 };
})();
