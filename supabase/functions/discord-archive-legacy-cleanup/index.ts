import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const URL=Deno.env.get("SUPABASE_URL")!;
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT=Deno.env.get("DISCORD_BOT_TOKEN")!;
const db=createClient(URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
const LEGACY_TOURNAMENT_ID="7c6f2c43-b25d-4a44-a991-4495126e78b1";
const LEGACY_TEXT=["SEXSI 1V1 CUP #001","SEXSI-1V1-001"];
async function sha256(value:string){
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));
 return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
async function deleteMessage(channelId:string,messageId:string){
 for(let attempt=0;attempt<5;attempt++){
  const response=await fetch("https://discord.com/api/v10/channels/"+channelId+"/messages/"+messageId,{
   method:"DELETE",headers:{Authorization:"Bot "+BOT}
  });
  if(response.status===204||response.status===404)return {ok:true,deleted:response.status===204};
  if(response.status===429){
   const data=await response.json().catch(()=>({}));
   const wait=Math.min(5000,Math.ceil(Number(data.retry_after||0.5)*1000)+100);
   await new Promise(resolve=>setTimeout(resolve,wait));
   continue;
  }
  const body=await response.text();
  return {ok:false,status:response.status,error:body.slice(0,200)};
 }
 return {ok:false,status:429,error:"Discord rate limit retry limit reached"};
}
Deno.serve(async(req:Request)=>{
 const headers={"Access-Control-Allow-Origin":"https://sexsi-tournament.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-sexsi-hook","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return Response.json({error:"Method not allowed"},{status:405,headers});
 const supplied=req.headers.get("x-sexsi-hook")||"";
 const {data:cfg,error:cfgError}=await db.from("discord_sync_config").select("secret_hash").eq("id",1).single();
 if(cfgError||!cfg||!supplied||await sha256(supplied)!==cfg.secret_hash)return Response.json({error:"Unauthorized"},{status:401,headers});
 if(!BOT)return Response.json({error:"Discord bot is not configured"},{status:500,headers});
 const [feedState,signupState,oldMatches,outbox]=await Promise.all([
  db.from("discord_match_feed_state").select("channel_id").eq("id",1).maybeSingle(),
  db.from("discord_tournament_signup_state").select("channel_id").eq("id",1).maybeSingle(),
  db.from("matches").select("id").eq("tournament_id",LEGACY_TOURNAMENT_ID),
  db.from("discord_match_event_outbox").select("discord_message_id").eq("tournament_id",LEGACY_TOURNAMENT_ID).not("discord_message_id","is",null)
 ]);
 const channelIds=new Set<string>(["1572861675223257188","1572860346702495784","1573001140419821588"]);
 if(feedState.data?.channel_id)channelIds.add(String(feedState.data.channel_id));
 if(signupState.data?.channel_id)channelIds.add(String(signupState.data.channel_id));
 const targetMessageIds=new Set<string>();
 for(const row of outbox.data??[])if(row.discord_message_id)targetMessageIds.add(String(row.discord_message_id));
 const matchIds=(oldMatches.data??[]).map((m:any)=>m.id);
 if(matchIds.length){
  const {data:reminders}=await db.from("discord_match_reminders").select("discord_message_id").in("match_id",matchIds).not("discord_message_id","is",null);
  for(const row of reminders??[])if(row.discord_message_id)targetMessageIds.add(String(row.discord_message_id));
 }
 const results:any[]=[];
 const deletedIds=new Set<string>();
 const feedChannel=feedState.data?.channel_id?String(feedState.data.channel_id):"";
 for(const id of targetMessageIds){
  if(!feedChannel)break;
  const result=await deleteMessage(feedChannel,id);
  if(result.ok){if(result.deleted)deletedIds.add(id);}
  else results.push({channel_id:feedChannel,message_id:id,...result});
 }
 let scanned=0,matched=0;
 for(const channelId of channelIds){
  let before="";
  for(let page=0;page<6;page++){
   const url="https://discord.com/api/v10/channels/"+channelId+"/messages?limit=100"+(before?"&before="+before:"");
   const response=await fetch(url,{headers:{Authorization:"Bot "+BOT}});
   if(!response.ok){results.push({channel_id:channelId,scan_error:response.status});break;}
   const messages=await response.json();
   if(!Array.isArray(messages)||messages.length===0)break;
   scanned+=messages.length;
   for(const message of messages){
    if(!message.author?.bot||deletedIds.has(String(message.id)))continue;
    const haystack=JSON.stringify({content:message.content,embeds:message.embeds??[]}).toUpperCase();
    if(!LEGACY_TEXT.some(term=>haystack.includes(term)))continue;
    matched++;
    const result=await deleteMessage(channelId,String(message.id));
    if(result.ok){if(result.deleted)deletedIds.add(String(message.id));}
    else results.push({channel_id:channelId,message_id:message.id,...result});
   }
   before=String(messages[messages.length-1].id);
   if(messages.length<100)break;
  }
 }
 return Response.json({success:results.length===0,scanned_messages:scanned,legacy_bot_messages_found:matched,deleted_messages:deletedIds.size,failures:results}, {headers});
});