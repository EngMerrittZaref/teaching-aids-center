import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
const sha=async(s:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function match(a:string,b:string){
  const aa=await sha(a),bb=await sha(b);let delta=0;
  for(let i=0;i<aa.length;i++)delta|=aa[i]^bb[i];
  return delta===0;
}
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const response=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
  if(req.method!=='GET')return response(405,{error:'Method not allowed'});
  const expected=Deno.env.get('SHEET_SYNC_TOKEN');
  const offered=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if(!expected||expected.length<32||!offered||offered.length>256||!(await match(expected,offered)))return response(401,{error:'Unauthorized'});
  try{
    const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await client.rpc('sheet_export_snapshot');
    if(error||!data)throw Error('Export unavailable');
    return response(200,data);
  }catch{return response(502,{error:'Export unavailable'});}
});
