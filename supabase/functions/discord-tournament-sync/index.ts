import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT = Deno.env.get("DISCORD_BOT_TOKEN")!;
const CHANNEL_ID = "1572861675223257188";
const SITE_URL = "https://sexsi-tournament.github.io/sexsi-tournaments/";
const TEAM_URL = SITE_URL + "profile.html#sexsi2v2Card";
const db = createClient(SUPABASE_URL, SERVICE);
async function sha256(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), b => b.toString(16).padStart(2, "0")).join("");
}
Deno.serve(async (req: Request) => {
  const cors = {"Access-Control-Allow-Origin":"https://sexsi-tournament.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-sexsi-hook","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return Response.json({error:"Method not allowed"},{status:405,headers:cors});
  const secret=req.headers.get("x-sexsi-hook")||"";
  const {data:cfg,error:cfgError}=await db.from("discord_sync_config").select("secret_hash").eq("id",1).single();
  if(cfgError||!cfg||!secret||await sha256(secret)!==cfg.secret_hash) return Response.json({error:"Unauthorized"},{status:401,headers:cors});
  const {data:settings,error:settingsError}=await db.from("sexsi_tournament_team_settings").select("tournament_code,registration_open,max_teams,prize_pool").eq("tournament_code","SEXSI-2V2-001").single();
  if(settingsError||!settings) return Response.json({error:"2V2 tournament settings unavailable"},{status:500,headers:cors});
  const [{count:teamCount,error:teamError},{count:playerCount,error:playerError}]=await Promise.all([
    db.from("teams").select("id",{count:"exact",head:true}).eq("tournament_code",settings.tournament_code).in("status",["pending_invite","ready"]),
    db.from("team_members").select("player_id",{count:"exact",head:true}).eq("tournament_code",settings.tournament_code).eq("member_status","accepted")
  ]);
  if(teamError||playerError) return Response.json({error:"Could not count registered teams"},{status:500,headers:cors});
  const teams=teamCount??0, players=playerCount??0, max=Number(settings.max_teams||16);
  const open=Boolean(settings.registration_open)&&teams<max;
  const payload={embeds:[{title:"🏆 SEXSI 2V2 CUP #001",description:"Official Standoff 2 team tournament hosted by SEXSI TOURNAMENTS.",color:open?15548997:5793266,fields:[
    {name:"🎮 FORMAT",value:"2V2 · BO1",inline:true},
    {name:"📊 REGISTRATION",value:open?"OPEN":"CLOSED",inline:true},
    {name:"👥 TEAMS",value:String(teams)+"/"+String(max),inline:true},
    {name:"🧑‍🤝‍🧑 PLAYERS",value:String(players)+"/"+String(max*2),inline:true},
    {name:"💰 PRIZE POOL",value:settings.prize_pool||"3000 GOLD",inline:true},
    {name:"🎟️ ENTRY",value:"FREE",inline:true}
  ],footer:{text:"SEXSI TOURNAMENTS · Official team tournament information"}}],components:[{type:1,components:[
    {type:2,style:5,label:"CREATE / JOIN TEAM",url:TEAM_URL},
    {type:2,style:5,label:"OPEN WEBSITE",url:SITE_URL},
    {type:2,style:5,label:"TOURNAMENT ARCHIVE",url:SITE_URL+"archive.html"}
  ]}]};
  const list=await fetch("https://discord.com/api/v10/channels/"+CHANNEL_ID+"/messages?limit=50",{headers:{Authorization:"Bot "+BOT}});
  if(!list.ok) return Response.json({error:"Could not inspect tournament channel",status:list.status},{status:502,headers:cors});
  const messages=await list.json();
  const existing=messages.find((m:any)=>m.author?.bot&&m.embeds?.some((e:any)=>["🏆 SEXSI 1V1 CUP #001","🏆 SEXSI 2V2 CUP #001"].includes(String(e.title??""))));
  const endpoint="https://discord.com/api/v10/channels/"+CHANNEL_ID+"/messages"+(existing?"/"+existing.id:"");
  const response=await fetch(endpoint,{method:existing?"PATCH":"POST",headers:{Authorization:"Bot "+BOT,"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok) return Response.json({error:"Discord API error",status:response.status,details:body},{status:502,headers:cors});
  return Response.json({success:true,action:existing?"updated":"created",message_id:body.id,teams,max_teams:max,players,registration_open:open},{headers:cors});
});