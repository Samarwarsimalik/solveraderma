// Track React Router storefront navigations, not private/account/admin screens.
import {useEffect,useRef} from 'react';
import {request} from './api';
const publicRoute=/^\/(?:about|shop(?:\/[a-z0-9-]+)?|journal(?:\/[a-z0-9-]+)?|categories|collections|wishlist|cart|checkout|help|faq|terms|privacy|shipping|returns)?\/?$/i;
const campaignKeys=['utm_source','utm_medium','utm_campaign','utm_id','utm_term','utm_content','gclid','gbraid','wbraid','fbclid'];
let configPromise,initialized='',previousPage='';
const isPublic=path=>publicRoute.test(path)&&!path.startsWith('//');
export function safePageUrl(path,search,origin){
  const url=new URL(path,origin);
  const params=new URLSearchParams(search);
  for(const key of campaignKeys){
    const value=params.get(key);
    if(value&&value.length<=160&&!value.includes('@'))url.searchParams.set(key,value);
  }
  return url.href;
}
function safeReferrer(ref,origin){
  try{const url=new URL(ref);if(!['https:','http:'].includes(url.protocol))return '';
    if(url.origin===origin)return isPublic(url.pathname)?url.origin+url.pathname:'';
    return url.origin+'/';
  }catch{return '';}
}
function initialize(id,page){
  if(initialized)return;
  initialized=id;
  window.dataLayer=window.dataLayer||[];
  window.gtag=function(){window.dataLayer.push(arguments);};
  window.gtag('js',new Date());
  window.gtag('config',id,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:page,page_referrer:safeReferrer(document.referrer,window.location.origin)});
  const script=document.createElement('script');
  script.async=true;script.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);
  document.head.appendChild(script);
}
export function useAnalytics(location,title){
  const last=useRef('');
  useEffect(()=>{
    const optedOut=navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true;
    if(!isPublic(location.pathname)||optedOut){
      if(initialized)window['ga-disable-'+initialized]=true;
      last.current='';return;
    }
    if(initialized)window['ga-disable-'+initialized]=false;
    const page=safePageUrl(location.pathname,location.search,window.location.origin);
    let cancelled=false;
    configPromise??=request('/analytics/config').catch(()=>{configPromise=null;return {};});
    configPromise.then(({measurementId:id})=>{
      if(cancelled||!/^[G]-[A-Z0-9]+$/.test(id||''))return;
      const visit=location.key+'|'+page;
      if(last.current===visit)return;
      initialize(id,page);
      window['ga-disable-'+id]=false;
      const ref=previousPage||safeReferrer(document.referrer,window.location.origin);
      const fields={page_location:page,page_referrer:ref,page_title:title};
      window.gtag('set',fields);
      window.gtag('event','page_view',{...fields,send_to:id});
      previousPage=page.split('?')[0];last.current=visit;
    });
    return ()=>{cancelled=true;};
  },[location.key,location.pathname,location.search,title]);
}
