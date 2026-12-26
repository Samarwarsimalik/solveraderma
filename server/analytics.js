import {signed,permit} from './accounts.js';
import {allowedDays,createAnalyticsClient,measurementId,reportConfig} from './analytics-report.js';

export function analyticsRoutes(app){
  const id=measurementId();
  const config=reportConfig();
  const client=config.error?null:createAnalyticsClient(config);
  app.get('/api/analytics/config',(_req,res)=>res.json({measurementId:id}));
  app.get('/api/admin/analytics',signed,permit('admin'),async(req,res)=>{
    const days=Number(req.query.days??30);
    if(!allowedDays.includes(days))return res.status(400).json({error:'Select a 7, 14, 30 or 90 day period.'});
    if(!client)return res.json({configured:false,measurementId:id,setup:config.error});
    try{
      const data=await client.history(days);
      res.json({configured:true,measurementId:id,days,...data});
    }catch(error){res.status(error.status||502).json({error:error.status?error.message:'Could not reach Google Analytics. Please retry.'});}
  });
  app.get('/api/admin/analytics/realtime',signed,permit('admin'),async(_req,res)=>{
    if(!client)return res.json({configured:false});
    try{res.json({configured:true,...await client.realtime()});}
    catch(error){res.status(error.status||502).json({error:error.status?error.message:'Could not reach Google Analytics realtime. Please retry.'});}
  });
}
