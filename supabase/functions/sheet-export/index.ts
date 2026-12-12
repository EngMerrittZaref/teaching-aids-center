import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
const sha=async(s:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function match(a:string,b:string){
  const aa=await sha(a),bb=await sha(b);let delta=0;
  for(let i=0;i<aa.length;i++)delta|=aa[i]^bb[i];
  return delta===0;
}
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const response=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
const MEDIA_LIMIT=300;
const MEDIA_BYTES_LIMIT=150*1024*1024;
Deno.serve(async req=>{
  if(req.method!=='GET')return response(405,{error:'Method not allowed'});
  const expected=Deno.env.get('SHEET_SYNC_TOKEN');
  const offered=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if(!expected||expected.length<32||!offered||offered.length>256||!(await match(expected,offered)))return response(401,{error:'Unauthorized'});
  const mode=new URL(req.url).searchParams.get('mode')||'sheet';
  try{
    const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
    if(mode==='backup'){
      const {data,error}=await client.rpc('backup_now');
      if(error||!data)throw Error('Backup unavailable');
      const snapshot=data as Record<string,unknown>&{media?:{name:string;size?:number|null}[]};
      const media=Array.isArray(snapshot.media)?snapshot.media:[];
      const total=media.reduce((sum,m)=>sum+(Number(m.size)||0),0);
      let media_urls:unknown[]=[];
      let media_note:string|null=null;
      if(media.length===0)media_note='no media stored yet';
      else if(media.length>MEDIA_LIMIT||total>MEDIA_BYTES_LIMIT)media_note='media list too large for a signed-URL copy; files were not linked';
      else{
        const signed=await Promise.all(media.map(async m=>{
          const {data:s}=await client.storage.from('catalog-media').createSignedUrl(m.name,7200);
          return {...m,url:s?.signedUrl??null};
        }));
        media_urls=signed;
      }
      return response(200,{...snapshot,media:media_urls.length?media_urls:media,media_note});
    }
    const {data,error}=await client.rpc('sheet_export_snapshot');
    if(error||!data)throw Error('Export unavailable');
    return response(200,data);
  }catch{return response(502,{error:'Export unavailable'})}
});
