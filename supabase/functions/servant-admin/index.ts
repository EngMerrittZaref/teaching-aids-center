import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
const respond=(code:number,data:unknown)=>new Response(JSON.stringify(data),{status:code,headers:{...cors,'Content-Type':'application/json'}});
const pattern=/^[a-z0-9][a-z0-9._-]{2,31}$/;
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return respond(405,{error:'method'});
  try{
    const token=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if(!token)return respond(401,{error:'unauthorized'});
    const url=Deno.env.get('SUPABASE_URL')!, serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const client=createClient(url,serviceKey,{auth:{autoRefreshToken:false,persistSession:false}});
    let user:{id:string}|null=null;let authDetail='';
    try{
      const anonKey=Deno.env.get('PUBLISHABLE_KEY')||Deno.env.get('SUPABASE_ANON_KEY')||serviceKey;
      const check=await fetch(url+'/auth/v1/user',{headers:{apikey:anonKey,Authorization:'Bearer '+token}});
      if(check.ok){const u=await check.json();if(u&&u.id)user={id:u.id};}
      else authDetail='auth '+check.status;
    }catch(e){authDetail='auth error';}
    if(!user)return respond(401,{error:'unauthorized',detail:authDetail});
    const {data:admin}=await client.from('profiles').select('role,active').eq('id',user.id).maybeSingle();
    if(admin?.role!=='admin'||!admin.active)return respond(403,{error:'forbidden'});
    const payload=await req.json();const action=payload?.action;
    if(!['create','edit','reset'].includes(action))return respond(400,{error:'input'});
    const password=payload.password;
    if(['create','reset'].includes(action)&&(typeof password!=='string'||password.length<10||new TextEncoder().encode(password).length>72))return respond(400,{error:'password'});
    const username=typeof payload.username==='string'?payload.username.trim().toLowerCase():'';
    const name=typeof payload.name==='string'?payload.name.trim():'';
    const days=payload.days;
    const duty=['servant','period','centre'].includes(payload?.duty)?payload.duty:'servant';
    const honorific=['ankel','miss'].includes(payload?.honorific)?payload.honorific:null;
    if(action!=='reset'&&(!pattern.test(username)||!name||name.length>120||!Array.isArray(days)||days.length>7||!days.every((x:unknown)=>Number.isInteger(x)&&Number(x)>=1&&Number(x)<=7)))return respond(400,{error:'input'});
    if(payload?.duty!==undefined&&!['servant','period','centre'].includes(payload.duty))return respond(400,{error:'input'});
    if(payload?.honorific!==undefined&&payload.honorific!==null&&!['ankel','miss'].includes(payload.honorific))return respond(400,{error:'input'});
    if(action==='create'){
      const {data,error}=await client.auth.admin.createUser({email:`${username}@example.com`,password,email_confirm:true});
      if(error||!data.user)return respond(409,{error:'unavailable_username'});
      const result=await client.from('profiles').insert({id:data.user.id,username,full_name:name,role:'servant',duty,honorific,allowed_days:[...new Set(days)],active:true});
      if(result.error){await client.auth.admin.deleteUser(data.user.id);return respond(409,{error:'save'});}
      return respond(200,{ok:true});
    }
    const id=typeof payload.id==='string'?payload.id:'';
    if(!/^[0-9a-f-]{36}$/i.test(id))return respond(400,{error:'input'});
    const {data:target}=await client.from('profiles').select('role,username').eq('id',id).maybeSingle();
    if(target?.role!=='servant'||!target.username)return respond(404,{error:'not_found'});
    if(action==='reset'){
      const {error}=await client.auth.admin.updateUserById(id,{password});
      return error?respond(400,{error:'password'}):respond(200,{ok:true});
    }
    if(username!==target.username)return respond(400,{error:'immutable_username'});
    const {error}=await client.from('profiles').update({full_name:name,duty,honorific,allowed_days:[...new Set(days)],active:payload.active===true}).eq('id',id).eq('role','servant');
    return error?respond(409,{error:'save'}):respond(200,{ok:true});
  }catch{return respond(400,{error:'input'});}
});
