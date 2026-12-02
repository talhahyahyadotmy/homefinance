import type { MetadataRoute } from "next";
export default function manifest():MetadataRoute.Manifest {
 return {id:"/",name:"Zaimu — Manage life. Together.",short_name:"Zaimu",description:"Private household finance",start_url:"/",scope:"/",display:"standalone",background_color:"#F8FAFC",theme_color:"#2563EB",lang:"ms",icons:[{src:"/zaimu-icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any"}]};
}
