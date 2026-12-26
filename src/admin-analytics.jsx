import React,{useEffect,useState} from 'react';
import {Activity,Users,Eye,Globe,MousePointer,RefreshCw,ExternalLink,Clock,TrendingUp} from 'lucide-react';
import {useLoad,Empty,Message} from './ui';
import {useStore} from './state';
import './admin-analytics.css';

const fmt=value=>Number(value||0).toLocaleString('en-IN');
const duration=value=>{const s=Math.round(value||0);return Math.floor(s/60)+'m '+s%60+'s';};
const dayLabel=date=>new Date(date+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
function Metric({title,value,detail,icon:Icon}){
  return <section className="panel admin-metric traffic-metric"><span className="metric-icon"><Icon size={19}/></span><span>{title}</span><strong>{value}</strong><small>{detail}</small></section>;
}
function Breakdown({title,rows,label,metric,metricTitle,secondary,secondaryTitle}){
  const peak=Math.max(1,...rows.map(r=>r[metric]||0));
  return <section className="panel traffic-breakdown"><h2>{title}</h2><div className="traffic-table-wrap">
    {rows.length?<table className="traffic-table"><thead><tr><th>Dimension</th><th>{metricTitle}</th>{secondary&&<th>{secondaryTitle}</th>}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}><td><span title={r[label]}>{r[label]}</span><div className="traffic-track"><div style={{width:Math.min(100,(r[metric]||0)/peak*100)+'%'}}/></div></td><td>{fmt(r[metric])}</td>{secondary&&<td>{fmt(r[secondary])}</td>}</tr>)}</tbody></table>:<p className="traffic-empty">No measured traffic for this period.</p>}
  </div></section>;
}
function DailyTrend({daily,days}){
  const [metric,setMetric]=useState('sessions');
  const peak=Math.max(1,...daily.map(r=>r[metric]||0));
  const choices=[['sessions','Sessions'],['screenPageViews','Page views'],['activeUsers','Daily active users']];
  const name=choices.find(x=>x[0]===metric)[1];
  const labels=[0,Math.floor((daily.length-1)/4),Math.floor((daily.length-1)/2),Math.floor((daily.length-1)*3/4),daily.length-1];
  return <section className="panel traffic-trend"><div className="traffic-section-head"><div><h2>Traffic over time</h2><p>Last {days} calendar days</p></div><label className="traffic-select"><span className="sr-only">Chart metric</span><select value={metric} onChange={e=>setMetric(e.target.value)}>{choices.map(([value,title])=><option key={value} value={value}>{title}</option>)}</select></label></div>
    <div className="traffic-chart" role="img" aria-label={name+' by day, max '+fmt(peak)}>
      <div className="traffic-axis"><span>{fmt(peak)}</span><span>{fmt(Math.round(peak/2))}</span><span>0</span></div>
      <div className="traffic-chart-body"><div className="traffic-bars" style={{gridTemplateColumns:'repeat('+daily.length+', minmax(0,1fr))'}}>{daily.map(row=><div key={row.date} className="traffic-bar-slot" title={dayLabel(row.date)+': '+fmt(row[metric])+' '+name.toLowerCase()}><div style={{height:(row[metric]||0)/peak*100+'%',minHeight:row[metric]?2:0}}/></div>)}</div><div className="traffic-date-labels">{labels.map(i=><span key={i}>{daily[i]?dayLabel(daily[i].date):''}</span>)}</div></div>
    </div>{daily.every(x=>!x[metric])&&<p className="traffic-empty">No measured activity yet.</p>}
  </section>;
}
function Setup({data}){
  return <section className="panel traffic-setup"><div className="metric-icon"><Globe size={22}/></div><h2>Connect Google Analytics reports</h2><p>Website tag: <strong>{data.measurementId||'Disabled'}</strong>. Traffic reporting requires a separate read-only Google Analytics Data API connection.</p><ol><li>Find the numeric Property ID in Google Analytics Admin.</li><li>Enable Google Analytics Data API in Google Cloud and create a service account.</li><li>Add that service account email as a Viewer in GA4 Property access management.</li><li>Set <code>GA4_PROPERTY_ID</code> and <code>GA4_SERVICE_ACCOUNT_JSON</code> in the backend environment, then restart or redeploy.</li></ol><p className="muted">{data.setup}</p><a href="https://analytics.google.com/" target="_blank" rel="noreferrer" className="button outline">Open Google Analytics <ExternalLink size={15}/></a></section>;
}
function TrafficDashboard(){
  const [days,setDays]=useState(30),record=useLoad('/admin/analytics?days='+days),real=useLoad('/admin/analytics/realtime');
  useEffect(()=>{const timer=setInterval(real.reload,30000);return()=>clearInterval(timer);},[]);
  const data=record.data,live=real.data;
  const refresh=()=>{record.reload();real.reload();};
  return <div className="traffic-dashboard">
    <header className="traffic-header"><div><h1>Traffic Analytics</h1><p>Website audience, acquisition and engagement · Google Analytics 4</p></div><div className="traffic-controls"><label className="traffic-select"><span className="sr-only">Date range</span><select value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,14,30,90].map(d=><option key={d} value={d}>Last {d} days</option>)}</select></label><button className="outline" onClick={refresh}><RefreshCw size={16}/> Refresh</button></div></header>
    {record.error&&<Message error={record.error}/>}
    {!data&&!record.error&&<div className="panel" role="status">Loading Google Analytics reports…</div>}
    {data&&!data.configured&&<Setup data={data}/>}
    {data?.configured&&<>
      <div className="panel traffic-status"><div><span className="traffic-dot"/> <strong>GA4 reporting connected</strong><small>{data.measurementId?' · '+data.measurementId:' · Collection disabled'} · Property time zone: {data.timeZone}</small></div><div className="traffic-status-right">Updated {new Date(data.updatedAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}<a href="https://analytics.google.com/" target="_blank" rel="noreferrer">Google Analytics <ExternalLink size={13}/></a></div></div>
      <div className="admin-metrics traffic-metrics">
        <Metric title="Total users" value={fmt(data.totals.totalUsers)} detail="Distinct users in period" icon={Users}/>
        <Metric title="Sessions" value={fmt(data.totals.sessions)} detail="Website visits" icon={MousePointer}/>
        <Metric title="Page views" value={fmt(data.totals.screenPageViews)} detail="Includes repeat views" icon={Eye}/>
        <Metric title="Active now" value={real.error?'—':live?.configured?fmt(live.activeUsers):'…'} detail={real.error?'Realtime unavailable':'Users in last 30 minutes'} icon={Activity}/>
        <Metric title="New users" value={fmt(data.totals.newUsers)} detail="First-time visitors" icon={TrendingUp}/>
        <Metric title="Active users" value={fmt(data.totals.activeUsers)} detail="Distinct active users in period" icon={Users}/>
        <Metric title="Engagement rate" value={(data.totals.engagementRate*100).toFixed(1)+'%'} detail="Engaged sessions / all sessions" icon={Globe}/>
        <Metric title="Avg. session duration" value={duration(data.totals.averageSessionDuration)} detail="Average time per session" icon={Clock}/>
      </div>
      {real.error&&<p className="traffic-empty" role="status">{real.error}</p>}
      {data.thresholded&&<p className="notice">Google has applied privacy thresholds to one or more reports. Some rows may be withheld.</p>}
      <DailyTrend daily={data.daily} days={days}/>
      <div className="traffic-grid">
        <Breakdown title="Traffic channels" rows={data.channels} label="sessionDefaultChannelGroup" metric="sessions" metricTitle="Sessions" secondary="activeUsers" secondaryTitle="Users"/>
        <Breakdown title="Sources / medium" rows={data.sources} label="sessionSourceMedium" metric="sessions" metricTitle="Sessions" secondary="activeUsers" secondaryTitle="Users"/>
        <Breakdown title="Countries" rows={data.countries} label="country" metric="activeUsers" metricTitle="Users" secondary="sessions" secondaryTitle="Sessions"/>
        <Breakdown title="Cities" rows={data.cities} label="city" metric="activeUsers" metricTitle="Users" secondary="sessions" secondaryTitle="Sessions"/>
        <Breakdown title="Devices" rows={data.devices} label="deviceCategory" metric="activeUsers" metricTitle="Users" secondary="sessions" secondaryTitle="Sessions"/>
        <Breakdown title="Browsers" rows={data.browsers} label="browser" metric="activeUsers" metricTitle="Users" secondary="sessions" secondaryTitle="Sessions"/>
        <Breakdown title="Top pages" rows={data.pages} label="pagePath" metric="screenPageViews" metricTitle="Views" secondary="activeUsers" secondaryTitle="Users"/>
      </div><p className="traffic-footnote">GA4 estimates measured traffic. Reports may lag, and ad blockers, consent settings and filters can affect totals. User counts in individual rows are not necessarily additive.</p>
    </>}
  </div>;
}
export default function TrafficAnalytics(){
  const {user}=useStore();
  return user?.role==='admin'?<TrafficDashboard/>:<Empty>Administrator access required.</Empty>;
}
