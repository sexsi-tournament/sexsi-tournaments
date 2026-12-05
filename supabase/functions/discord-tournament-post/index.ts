import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const URL=Deno.env.get("SUPABASE_URL")!;
const ANON=Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BOT=Deno.env.get("DISCORD_BOT_TOKEN")!;
const CHANNEL_ID="1572861675223257188";
const SITE="https://sexsi-tournament.github.io/sexsi-tournaments/";
Deno.serve(async(req:Request)=>{
 const cors={"Access-Control-Allow-Origin":"https://sexsi-tournament.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return Response.json({error:"Method not allowed"},{status:405,headers:cors});
 const auth=req.headers.get("Authorization")||"",token=auth.startsWith("Bearer ")?auth.slice(7):"";
 if(!token)return Response.json({error:"Unauthorized"},{status:401,headers:cors});
 const userClient=createClient(URL,ANON,{global:{headers:{Authorization:"Bearer "+token}},auth:{persistSession:false,autoRefreshToken:false}});
 const [{data:user,error:userError}, {data:allowed,error:permissionError}]=await Promise.all([userClient.auth.getUser(token),userClient.rpc("sexsi_has_admin_permission",{p_permission:"publish_discord"})]);
 if(userError||!user||permissionError||allowed!==true)return Response.json({error:"Forbidden"},{status:403,headers:cors});
 const db=createClient(URL,SERVICE);
 const {data:s,error}=await db.from("sexsi_tournament_team_settings").select("tournament_code,registration_open,max_teams,prize_pool").eq("tournament_code","SEXSI-2V2-001").single();
 if(error||!s)return Response.json({error:"2V2 settings unavailable"},{status:500,headers:cors});
 const [{count:teams,error:te},{count:players,error:pe}]=await Promise.all([
 db.from("teams").select("id",{count:"exact",head:true}).eq("tournament_code",s.tournament_code).in("status",["pending_invite","ready"]),
 db.from("team_members").select("player_id",{count:"exact",head:true}).eq("tournament_code",s.tournament_code).eq("member_status","accepted")]);
 if(te||pe)return Response.json({error:"Could not count teams"},{status:500,headers:cors});
 const count=teams??0,max=Number(s.max_teams||16),open=Boolean(s.registration_open)&&count<max;
 const payload={embeds:[{title:"🏆 SEXSI 2V2 CUP #001",description:"Official Standoff 2 team tournament hosted by SEXSI TOURNAMENTS.",color:open?15548997:5793266,fields:[
 {name:"🎮 FORMAT",value:"2V2 · BO1",inline:true},{name:"📊 REGISTRATION",value:open?"OPEN":"CLOSED",inline:true},
 {name:"👥 TEAMS",value:count+"/"+max,inline:true},{name:"🧑‍🤝‍🧑 PLAYERS",value:(players??0)+"/"+(max*2),inline:true},
 {name:"💰 PRIZE POOL",value:s.prize_pool||"3000 GOLD",inline:true},{name:"🎟️ ENTRY",value:"FREE",inline:true}
 ],footer:{text:"SEXSI TOURNAMENTS · Official team tournament information"}}],components:[{type:1,components:[
 {type:2,style:5,label:"CREATE / JOIN TEAM",url:SITE+"profile.html#sexsi2v2Card"},
 {type:2,style:5,label:"OPEN WEBSITE",url:SITE}
 ]}]};
 const list=await fetch("https://discord.com/api/v10/channels/"+CHANNEL_ID+"/messages?limit=50",{headers:{Authorization:"Bot "+BOT}});
 if(!list.ok)return Response.json({error:"Could not inspect Discord channel",status:list.status},{status:502,headers:cors});
 const messages=await list.json();
 const old=messages.find((m:any)=>m.author?.bot&&m.embeds?.some((e:any)=>["🏆 SEXSI 1V1 CUP #001","🏆 SEXSI 2V2 CUP #001"].includes(String(e.title??""))));
 const url="https://discord.com/api/v10/channels/"+CHANNEL_ID+"/messages"+(old?"/"+old.id:"");
 const response=await fetch(url,{method:old?"PATCH":"POST",headers:{Authorization:"Bot "+BOT,"Content-Type":"application/json"},body:JSON.stringify(payload)});
 const body=await response.json().catch(()=>({}));
 if(!response.ok)return Response.json({error:"Discord API error",status:response.status,details:body},{status:502,headers:cors});
 return Response.json({success:true,action:old?"updated":"created",message_id:body.id,teams:count,max_teams:max},{headers:cors});
});