import React,{useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';

// Native scroll-snap keeps touch, trackpad and keyboard navigation working
// without duplicating cards or introducing a carousel library.
export function HomeCarousel({children,columns=4,label,heading}){
  const track=useRef(null),[edges,setEdges]=useState({start:true,end:true});
  const items=React.Children.toArray(children);
  useEffect(()=>{
    const el=track.current;
    if(!el)return;
    const update=()=>setEdges({start:el.scrollLeft<=2,end:el.scrollLeft+el.clientWidth>=el.scrollWidth-2});
    const observer=new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener('scroll',update,{passive:true});
    update();
    return ()=>{observer.disconnect();el.removeEventListener('scroll',update);};
  },[items.length]);
  function move(direction){
    const el=track.current;if(!el)return;
    const first=el.firstElementChild,second=first?.nextElementSibling;
    const step=second?second.offsetLeft-first.offsetLeft:first?.getBoundingClientRect().width||el.clientWidth;
    const count=Math.max(1,Math.round(el.clientWidth/step));
    el.scrollBy({left:direction*step*count,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }
  if(!items.length)return null;
  return <div className="home-carousel" data-columns={columns} style={{'--home-columns':columns}} role="region" aria-label={label}>
    <div className="home-carousel-heading">{heading}{(!edges.start||!edges.end)&&<div className="home-carousel-nav">
      <button type="button" disabled={edges.start} aria-label={'Previous '+label} onClick={()=>move(-1)}><ChevronLeft size={21}/></button>
      <button type="button" disabled={edges.end} aria-label={'Next '+label} onClick={()=>move(1)}><ChevronRight size={21}/></button>
    </div>}</div>
    <div className="home-carousel-track" ref={track} tabIndex={(!edges.start||!edges.end)?0:undefined} aria-label={label+' cards'} onKeyDown={e=>{if(e.target!==track.current)return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}}}>
      {items.map(item=><div className="home-slide" key={item.key}>{item}</div>)}
    </div>
  </div>;
}
