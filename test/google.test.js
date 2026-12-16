import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {randomToken,safeReturn,validateGoogleClaims,verifyGoogleToken} from '../server/google.js';
import {paymentPollSelector} from '../server/orders.js';
const clientId='test-client.apps.googleusercontent.com',nonce=randomToken();
const now=Math.floor(Date.now()/1000);
const claims={iss:'https://accounts.google.com',sub:'12345',aud:clientId,email:'Test@example.com',email_verified:true,name:'Test User',iat:now,exp:now+300,nonce};
test('Google claims require issuer, audience, verified email, nonce and expiry',()=>{
  assert.deepEqual(validateGoogleClaims(claims,nonce,clientId),{sub:'12345',email:'test@example.com',name:'Test User'});
  for(const patch of [{iss:'https://attacker.example'},{aud:'other'},{azp:'other'},{email_verified:false},{exp:now-1},{nonce:'other'},{sub:''}])assert.throws(()=>validateGoogleClaims({...claims,...patch},nonce,clientId),/verified/);
});
test('Google token signature and key must match',()=>{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const key={...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256',use:'sig'};
  const encoded=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  const partial=encoded({alg:'RS256',kid:'test'})+'.'+encoded(claims);
  const sig=sign('RSA-SHA256',Buffer.from(partial),privateKey).toString('base64url');
  assert.equal(verifyGoogleToken(partial+'.'+sig,[key],nonce,clientId).sub,'12345');
  assert.throws(()=>verifyGoogleToken(partial+'.'+sig,[],nonce,clientId),/signature/);
  const bad=encoded({alg:'RS256',kid:'test'})+'.'+encoded({...claims,email:'attacker@example.com'})+'.'+sig;
  assert.throws(()=>verifyGoogleToken(bad,[key],nonce,clientId),/signature/);
});
test('Google redirect rejects external and auth paths',()=>{
  for(const path of ['//evil.com','/\\evil.com','https://evil.com','/api/auth/google/start','/login','/../api/order','/\n/evil.com'])assert.equal(safeReturn(path),'/account');
  assert.equal(safeReturn('/checkout?step=2'),'/checkout?step=2');
});
test('payment polling includes unexpired pending payments and excludes paid records',()=>{
  const time=new Date();
  for(const method of ['stripe','razorpay']){
    assert.deepEqual(paymentPollSelector(method,time),{method,payment:'awaiting',$or:[{nextPaymentCheckAt:null},{nextPaymentCheckAt:{$lte:time}}]});
  }
});
