import React,{useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {MapPin} from 'lucide-react';
import {request} from './api';
import {Field,Message} from './ui';

import {mergeLookup,indiaStates,stateName,phoneInput,phonePattern} from '../shared/address.js';
export {emptyAddress} from '../shared/address.js';
export function PhoneField({label='Mobile number',value,onChange,...props}){
  return <Field label={label} type="tel" inputMode="tel" autoComplete="tel" maxLength={16} pattern={phonePattern} placeholder="+91 9876543210" value={value} onChange={e=>onChange(phoneInput(e.target.value))} onBlur={e=>{if(!e.target.value.trim())onChange('+91');}} {...props}/>;
}
function PinMap({point,onPoint,config}){
  const container=useRef(null),marker=useRef(null),mapRef=useRef(null);
  const change=useRef(onPoint);
  change.current=onPoint;
  useEffect(()=>{
    const map=L.map(container.current).setView([point.lat,point.lng],16);
    mapRef.current=map;
    L.tileLayer(config.tile||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:String(config.attribution||'© OpenStreetMap contributors').replace(/[<>&]/g,''),maxZoom:19
    }).addTo(map);
    const pin=L.divIcon({className:'drop-pin',html:'<span></span>',iconSize:[28,28],iconAnchor:[14,25]});
    const mark=L.marker([point.lat,point.lng],{draggable:true,icon:pin,title:'Delivery pin'}).addTo(map);
    marker.current=mark;
    const update=position=>change.current({lat:position.lat,lng:position.lng});
    mark.on('dragend',()=>update(mark.getLatLng()));
    map.on('click',event=>update(event.latlng));
    return()=>{map.remove();marker.current=null;mapRef.current=null;};
  },[config.tile,config.attribution]);
  useEffect(()=>{
    marker.current?.setLatLng([point.lat,point.lng]);if(mapRef.current&&!mapRef.current.getBounds().contains([point.lat,point.lng]))mapRef.current.panTo([point.lat,point.lng]);
  },[point.lat,point.lng]);
  return <div ref={container} className="map" aria-label="Map with draggable delivery pin"/>;
}
export function AddressForm({value,onChange,mapConfig={},location=false,onLookupBusy}){
  const [pin,setPin]=useState(null),[message,setMessage]=useState({}),[busy,setBusy]=useState(false);
  const latest=useRef(value);latest.current=value;
  const active=useRef(true),busyCallback=useRef(onLookupBusy);busyCallback.current=onLookupBusy;
  useEffect(()=>{active.current=true;return()=>{active.current=false;busyCallback.current?.(false);};},[]);
  const changeBusy=next=>{if(active.current){setBusy(next);busyCallback.current?.(next);}};
  const set=(key,val)=>onChange({...latest.current,[key]:val});
  async function lookup(position){
    const confirmed={lat:Number(position.lat.toFixed(6)),lng:Number(position.lng.toFixed(6))};
    changeBusy(true);setMessage({});
    try{
      if(!mapConfig.reverse){
        if(active.current){set('point',confirmed);setMessage({error:'Location detected, but automatic address lookup is unavailable. Enter your PIN code, city and state manually.'});}
        return;
      }
      const found=await request('/checkout/reverse','POST',confirmed);
      if(!active.current)return;
      // Never guess missing postal codes or retain stale geographic fields from another location.
      const address=mergeLookup(latest.current,found,confirmed);
      onChange(address);
      setMessage(address.city&&address.region&&address.postal?{note:'Location filled automatically. Verify your address and PIN code before ordering.'}:{note:'Location detected. Please fill in any missing address details.'});
    }catch(error){
      if(active.current){set('point',confirmed);setMessage({error:error.message+' You can still enter your address manually.'});}
    }finally{changeBusy(false);}
  }
  function locate(){
    setMessage({});
    if(!navigator.geolocation){setMessage({error:'Location is unavailable. Enter your address below.'});return;}
    changeBusy(true);
    navigator.geolocation.getCurrentPosition(position=>{
      if(!active.current)return;
      const next={lat:position.coords.latitude,lng:position.coords.longitude};
      setPin(next);void lookup(next);
    },error=>{
      if(!active.current)return;
      setMessage({error:error.code===1?'Location permission denied. Enter your address below.':'We could not locate you. Enter your address below.'});changeBusy(false);
    },{enableHighAccuracy:true,maximumAge:0,timeout:12000});
  }
  function movePin(next){setPin(next);setMessage({note:'Pin moved. Select Confirm delivery pin to update the address.'});}
  return <>
    {location&&<div className="location">
      <button type="button" className="outline" disabled={busy} onClick={locate}><MapPin size={16}/> {busy?'Finding your address…':'Use my current location'}</button>
      <p className="muted">{mapConfig.reverse?'Using location shares the coordinates with the configured address lookup provider to fill your delivery details.':'Location pins are available; automatic address lookup is not configured.'}</p>
      {value.point&&<button type="button" className="text" disabled={busy} onClick={()=>{set('point',null);setPin(null);setMessage({});}}>Remove saved pin</button>}
      {pin&&<><PinMap point={pin} onPoint={next=>{if(!busy)movePin(next);}} config={mapConfig}/>
        <div className="coordinates"><Field label="Pin latitude" type="number" step="any" disabled={busy} value={pin.lat} onChange={e=>{const n=Number(e.target.value);if(Math.abs(n)<=90)movePin({...pin,lat:n});}}/>
          <Field label="Pin longitude" type="number" step="any" disabled={busy} value={pin.lng} onChange={e=>{const n=Number(e.target.value);if(Math.abs(n)<=180)movePin({...pin,lng:n});}}/></div>
        <button type="button" disabled={busy} onClick={()=>lookup(pin)}>Confirm delivery pin</button></>}
      <Message {...message}/>
    </div>}
    <div className="field-grid">
      <Field label="Full name" required maxLength={80} disabled={busy} value={value.name||''} autoComplete="shipping name" onChange={e=>set('name',e.target.value)}/>
      <PhoneField label="Mobile number (India +91)" required disabled={busy} value={value.phone||'+91'} onChange={number=>set('phone',number)} autoComplete="shipping tel"/>
      <Field label="PIN code" required disabled={busy} value={value.postal||''} inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} autoComplete="shipping postal-code" placeholder="6-digit PIN" onChange={e=>set('postal',e.target.value.replace(/\D/g,'').slice(0,6))}/>
      <Field label="State / UT"><select required disabled={busy} autoComplete="shipping address-level1" value={stateName(value.region)} onChange={e=>set('region',e.target.value)}><option value="">Select state</option>{value.region&&!indiaStates.includes(stateName(value.region))&&<option value={stateName(value.region)}>{stateName(value.region)}</option>}{indiaStates.map(state=><option key={state} value={state}>{state}</option>)}</select></Field>
      <Field label="City / town" required disabled={busy} maxLength={80} value={value.city||''} autoComplete="shipping address-level2" onChange={e=>set('city',e.target.value)}/>
      <Field label="Flat / house number" required disabled={busy} maxLength={80} value={value.house||''} autoComplete="shipping address-line1" onChange={e=>set('house',e.target.value)}/>
      <Field label="Street / locality" required disabled={busy} maxLength={180} value={value.street||''} autoComplete="shipping address-line2" onChange={e=>set('street',e.target.value)}/>
      <Field label="Landmark (optional)" disabled={busy} maxLength={120} value={value.landmark||''} autoComplete="off" onChange={e=>set('landmark',e.target.value)}/>
    </div>
    <Field label="Delivery instructions"><textarea rows={2} maxLength={300} disabled={busy} value={value.instructions||''} onChange={e=>set('instructions',e.target.value)}/></Field>
  </>;
}
