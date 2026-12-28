import { projects as fallback, type Project } from "@/data/projects";

type DriveMedia={id:string;secureUrl:string;resourceType:string;alt:string;order:number;kind?:"cover"|"hero"|"gallery"};
type DriveProject={id:string;slug:string;title:string;description:string;status:"draft"|"published";coverMediaId:string|null;updatedAt:string;createdAt:string;sortOrder?:number;media:DriveMedia[];portfolio?:Record<string,any>};
const prefix=()=>process.env.DRIVE_REDIS_PREFIX||"pvdrive:v1";
async function redis<T>(args:(string|number)[]):Promise<T>{
 const url=process.env.KV_REST_API_URL,token=process.env.KV_REST_API_TOKEN;
 if(!url||!token) throw new Error("Drive Redis não configurado no portfólio");
 const response=await fetch(url,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(args),cache:"no-store"});
 if(!response.ok) throw new Error("Falha ao consultar Drive");
 const body=await response.json();if(body.error)throw new Error(body.error);return body.result as T;
}
function mapProject(p:DriveProject,index:number):Project{
 const meta=p.portfolio||{};
 const media=[...(p.media||[])].sort((a,b)=>a.order-b.order);
 const cover=media.find(m=>m.id===p.coverMediaId)||media.find(m=>m.kind==="cover");
 const gallery=media.filter(m=>m.kind==="gallery"&&m.resourceType!=="video"&&m.id!==p.coverMediaId);
 const videos=media.filter(m=>m.resourceType==="video").map(m=>m.secureUrl);
 const originalImages=Array.isArray(meta.images)?meta.images:[];
 return {id:index+1,slug:p.slug,title:p.title,subtitle:meta.subtitle||p.title,category:meta.category||"PROJECT / DIGITAL",year:meta.year||String(new Date().getFullYear()),description:p.description||"",shortDescription:meta.shortDescription||p.description||"",result:meta.result||"",coverImage:cover?.secureUrl||meta.coverImage||"",hoverImage:cover?.secureUrl||meta.hoverImage||meta.coverImage||"",heroImage:media.find(m=>m.kind==="hero")?.secureUrl||meta.heroImage||cover?.secureUrl||"",images:gallery.length?gallery.map(m=>m.secureUrl):originalImages,videos:videos.length?videos:(Array.isArray(meta.videos)?meta.videos:[]),services:Array.isArray(meta.services)?meta.services:[],tools:Array.isArray(meta.tools)?meta.tools:[],client:meta.client||"",credits:Array.isArray(meta.credits)?meta.credits:[],color:meta.color||"#5563ff",featured:meta.featured!==false,concept:meta.concept,process:meta.process};
}
export async function getPublishedProjects():Promise<Project[]>{
 try{
  const ids=(await redis<string[]|null>(["SMEMBERS",`${prefix()}:project-ids`]))||[];
  if(!ids.length)return fallback;
  const values=await Promise.all(ids.map(id=>redis<string|null>(["GET",`${prefix()}:project:${id}`])));
  const published=values.filter((v):v is string=>Boolean(v)).map(v=>JSON.parse(v) as DriveProject).filter(p=>p.status==="published").sort((a,b)=>(a.sortOrder??999)-(b.sortOrder??999)||a.createdAt.localeCompare(b.createdAt)).map(mapProject);
  return published;
 }catch{return fallback;}
}
