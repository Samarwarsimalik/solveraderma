import {env,demo,fail} from './core.js';
export function codVerificationMode(settings=env,developmentDemo=demo){
  const mode=settings.COD_VERIFICATION_MODE|| (developmentDemo?'sms':'account');
  if(!['account','sms','email'].includes(mode))fail(500,'Invalid COD_VERIFICATION_MODE.');
  return mode;
}
export function codVerificationAvailable(mode,settings=env,developmentDemo=demo){
  return mode==='account'||developmentDemo||(mode==='sms'?Boolean(settings.TWILIO_ACCOUNT_SID&&settings.TWILIO_AUTH_TOKEN&&settings.TWILIO_FROM):Boolean(settings.SMTP_HOST&&settings.MAIL_FROM));
}
