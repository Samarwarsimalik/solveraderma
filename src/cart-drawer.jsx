import React,{useEffect,useRef} from 'react';
import {Link} from 'react-router-dom';
import {ShoppingBag,X,Minus,Plus,Trash2,ArrowRight} from 'lucide-react';
import {useStore} from './state';
import {Image,Message,useLoad} from './ui';
import {money} from './api';

export function CartDrawer(){
  const {cart,cartOpen,closeCart,updateCart,user,ready}=useStore();
  const dialog=useRef(null);
  const ids=[...new Set(cart.map(row=>row.product))].sort().join(',');
  const record=useLoad(cartOpen&&ids?'/products?ids='+encodeURIComponent(ids):null);
  const products=new Map((record.data||[]).map(item=>[String(item._id),item]));
  const lines=cart.map(row=>({...row,item:products.get(row.product),option:products.get(row.product)?.variants.find(v=>v.id===row.variant)}));
  const count=cart.reduce((sum,row)=>sum+row.quantity,0);
  const total=lines.reduce((sum,row)=>sum+(row.option?.price||0)*row.quantity,0);
  const valid=lines.length&&lines.every(row=>row.option&&row.quantity<=row.option.stock);
  useEffect(()=>{
    const el=dialog.current;
    if(!el)return;
    if(cartOpen){
      if(!el.open)el.showModal();
      const previous=document.body.style.overflow;document.body.style.overflow='hidden';
      return ()=>{document.body.style.overflow=previous;if(el.open)el.close();};
    }
    if(el.open)el.close();
  },[cartOpen]);
  function change(line,quantity){
    updateCart(old=>old.flatMap(row=>row.product!==line.product||row.variant!==line.variant?[row]:quantity>0?[{...row,quantity}]:[]));
  }
  return <dialog ref={dialog} className="side-cart" aria-labelledby="side-cart-title"
    onCancel={e=>{e.preventDefault();closeCart();}} onClick={e=>{if(e.target===e.currentTarget)closeCart();}}>
    <div className="side-cart-shell">
      <header className="side-cart-header">
        <div><h2 id="side-cart-title">Your Bag <span>{count}</span></h2><p>{count} {count===1?'item':'items'}</p></div>
        <button type="button" className="drawer-close" aria-label="Close cart" onClick={closeCart}><X size={24}/></button>
      </header>
      {!cart.length?<div className="side-cart-empty"><ShoppingBag size={44}/><h3>Your bag is empty</h3><Link className="button" to="/shop" onClick={closeCart}>Shop now <ArrowRight size={17}/></Link></div>:
       <>
        <div className="side-cart-lines">
          {record.error?<><Message error={record.error}/><button className="outline" onClick={record.reload}>Try again</button></>:
          !record.data?<p role="status">Loading your bag…</p>:
          lines.map(line=><article className="drawer-line" key={line.product+':'+line.variant}>
            <Link to={line.item?'/shop/'+line.item.slug:'/cart'} onClick={closeCart}><Image image={line.item?.images?.[0]}/></Link>
            <div className="drawer-line-copy"><strong>{line.item?.title||'Product unavailable'}</strong><small>{line.option?.label||'Unavailable'}</small>
              {line.option&&<strong className="drawer-price">{money(line.option.price*line.quantity)}</strong>}
              {(!line.option||line.quantity>line.option.stock)&&<small className="drawer-stock-error">Update or remove this item.</small>}
              <div className="drawer-line-actions"><div className="drawer-quantity"><button type="button" aria-label={'Decrease quantity of '+(line.item?.title||'item')} onClick={()=>change(line,line.quantity-1)}><Minus size={15}/></button><span aria-live="polite">{line.quantity}</span><button type="button" aria-label={'Increase quantity of '+(line.item?.title||'item')} disabled={!line.option||line.quantity>=Math.min(25,line.option.stock)} onClick={()=>change(line,line.quantity+1)}><Plus size={15}/></button></div>
                <button type="button" className="drawer-remove" aria-label={'Remove '+(line.item?.title||'item')} onClick={()=>change(line,0)}><Trash2 size={17}/></button>
              </div>
            </div>
          </article>)}
        </div>
        <footer className="side-cart-footer"><div className="side-cart-total"><span>Subtotal</span><strong>{record.data?money(total):'—'}</strong></div><p>Shipping and tax are calculated at checkout.</p>
          <Link to="/cart" className="button outline view-bag" onClick={closeCart}><ShoppingBag size={17}/> View Bag</Link>
          {valid&&record.data?<Link to={ready&&!user?'/register?next=checkout':'/checkout'} className="button cart-add" onClick={closeCart}>{ready&&!user?'Register to checkout':'Checkout'} <ArrowRight size={18}/></Link>:<button disabled>Checkout <ArrowRight size={18}/></button>}
          <button type="button" className="text" onClick={closeCart}>Continue shopping</button>
        </footer>
      </>}
    </div>
  </dialog>;
}
