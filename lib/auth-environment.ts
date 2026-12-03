type Env = Record<string,string|undefined>;
export const productionOrigin = "https://myzaimu.vercel.app";
export const previewOrigin = "https://zaimu-git-feature-ui-ux-v2-talhahyahyamy-5025s-projects.vercel.app";
export const productionRef = "ebtnnltsufoddiovtnya";
export function resolveAuthEnvironment(env:Env) {
  const preview = env.VERCEL_ENV === "preview";
  const origin = preview ? previewOrigin : productionOrigin;
  if (preview) {
    const ref = env.ZAIMU_PREVIEW_SUPABASE_REF;
    const key = env.ZAIMU_PREVIEW_SUPABASE_PUBLISHABLE_KEY;
    if (env.VERCEL_GIT_COMMIT_REF !== "feature/ui-ux-v2" || !ref || !/^[a-z0-9]{20}$/.test(ref) || ref === productionRef || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))
      return {origin,preview,config:null};
    return {origin,preview,config:{url:`https://${ref}.supabase.co`,key}};
  }
  const url=env.NEXT_PUBLIC_SUPABASE_URL, key=env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (env.VERCEL_ENV !== "production" || url !== `https://${productionRef}.supabase.co` || !key)
    return {origin,preview,config:null};
  return {origin,preview,config:{url,key}};
}
export const authEnvironment=()=>resolveAuthEnvironment(process.env);
export function isAuthHost(host:string|null,origin:string) {
  return host===new URL(origin).host;
}
