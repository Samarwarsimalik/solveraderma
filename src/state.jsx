import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {request} from './api';
import {useLoad} from './ui';
const State=createContext(null);
export const useStore=()=>useContext(State);
const guestWishKey='hh-guest-wishlist';
const readGuestWish=()=>{try{const v=JSON.parse(localStorage.getItem(guestWishKey)||'[]');return Array.isArray(v)?[...new Set(v.filter(id=>typeof id==='string'&&/^[a-f0-9]{24}$/i.test(id)))].slice(0,100):[];}catch{return [];}};
const fromDisk=()=>{try{return JSON.parse(localStorage.getItem('hh-guest-cart')||'[]');}catch{return [];}};

export function Store({children}){
  const [user,setUser]=useState(null),[ready,setReady]=useState(false),[cart,setCart]=useState(fromDisk),[error,setError]=useState('');
  const [cartOpen,setCartOpen]=useState(false),[guestWishlist,setGuestWishlist]=useState(readGuestWish);
  const account=useRef(null),pending=useRef(Promise.resolve()),wishPending=useRef(Promise.resolve()),guestWishRef=useRef(guestWishlist),currentCart=useRef(cart);
  function storeGuestWishlist(ids){guestWishRef.current=ids;setGuestWishlist(ids);try{localStorage.setItem(guestWishKey,JSON.stringify(ids));}catch{}}
  const config=useLoad('/config');
  async function hydrate(profile,merge=false){
    account.current=profile?.id||null;
    setUser(profile);
    if(!profile)return;
    const guest=merge?fromDisk():[];
    let next=profile.cart||[];
    if(guest.length){
      try{
        next=await request('/account/cart','PUT',{items:guest,merge:true});
        localStorage.removeItem('hh-guest-cart');
      }catch(err){setError(err.message);}
    }
    if(account.current===profile.id){currentCart.current=next;setCart(next);}
    if(merge&&guestWishRef.current.length&&account.current===profile.id){
      let ids=profile.wishlist||[],remaining=[];
      for(const product of guestWishRef.current){
        if(ids.includes(product))continue;
        if(ids.length>=100){remaining.push(product);continue;}
        try{ids=await request('/account/wishlist/'+product,'PUT',{saved:true});}
        catch(err){if(err.status!==404)remaining.push(product);}
      }
      if(account.current===profile.id){setUser(old=>old?.id===profile.id?{...old,wishlist:ids}:old);storeGuestWishlist(remaining);}
    }
  }
  useEffect(()=>{request('/me').then(profile=>hydrate(profile,true)).catch(err=>setError(err.message)).finally(()=>setReady(true));},[]);
  function updateCart(transform,save=true){
    const next=typeof transform==='function'?transform(currentCart.current):transform;
    currentCart.current=next;setCart(next);
    const who=account.current;
    if(!who){localStorage.setItem('hh-guest-cart',JSON.stringify(next));return;}
    if(save)pending.current=pending.current.catch(()=>{}).then(async()=>{
      if(account.current===who) await request('/account/cart','PUT',{items:next});
    }).catch(err=>setError(err.message));
  }
  function add(product,variant,quantity=1){
    if(!variant||variant.stock<1||!Number.isInteger(quantity)||quantity<1)return false;
    const rows=currentCart.current;
    const line=rows.find(row=>row.product===product&&row.variant===variant.id);
    if((line?.quantity||0)+quantity>Math.min(variant.stock,25)||(!line&&rows.length>=40))return false;
    updateCart(line?rows.map(row=>row===line?{...row,quantity:row.quantity+quantity}:row):[...rows,{product,variant:variant.id,quantity}]);
    setCartOpen(true);return true;
  }
  async function logout(){
    await pending.current.catch(()=>{});await wishPending.current.catch(()=>{});
    await request('/auth/logout','POST',{});
    account.current=null;setUser(null);setCartOpen(false);currentCart.current=fromDisk();setCart(currentCart.current);
  }
  async function wishlist(product,saved){
    if(!ready)throw new Error('Please wait for the store to load.');
    const who=account.current;
    if(!who){
      const next=saved?[...new Set([...guestWishRef.current,product])]:guestWishRef.current.filter(id=>id!==product);
      if(next.length>100)throw new Error('Wishlist is full.');
      storeGuestWishlist(next);return;
    }
    const task=wishPending.current.catch(()=>{}).then(async()=>{
      if(account.current!==who)throw new Error('Your account changed. Please try again.');
      const ids=await request('/account/wishlist/'+product,'PUT',{saved});
      if(account.current===who)setUser(old=>old?.id===who?{...old,wishlist:ids}:old);
    });
    wishPending.current=task;return task;
  }
  return <State.Provider value={{user,setUser,ready,error,config:config.data||{},refreshConfig:config.reload,cart,add,updateCart,hydrate,logout,wishlist,cartOpen,openCart:()=>setCartOpen(true),closeCart:()=>setCartOpen(false),savedIds:user?.wishlist||guestWishlist,
    flush:()=>pending.current}}>{children}</State.Provider>;
}
