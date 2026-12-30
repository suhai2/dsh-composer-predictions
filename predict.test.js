import test from 'node:test';
import assert from 'node:assert/strict';
import { mount } from './index.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { coverage, isPredicting, parse, measure } from './predict.js';

const usage = (read, total = 10000) => ({ inputTokens:total-read, cacheReadTokens:read, outputTokens:13, totalTokens:total+13 });
const main = Object.freeze({sessionId:'chat', provider:'test',model:'m',reasoningEffort:'high',system:'fixed',messages:Object.freeze([{role:'user',content:[{type:'text',text:'hello'}]}]),tools:[{name:'a'}],toolHistory:{tools:[],updates:[]},maxTokens:8192});
const answer = {role:'assistant',source:{provider:'test',model:'m',replayState:{blocks:[]}},content:[{type:'text',text:'answer'}]};
function temp(t) {
  const dir=mkdtempSync(join(import.meta.dirname,'.prediction-test-'));
  t.after(()=>{
    assert.equal(dirname(dir),import.meta.dirname);
    assert.match(basename(dir),/^\.prediction-test-[\w-]+$/);
    rmSync(dir,{recursive:true});
  });
  return dir;
}
function setup(t, response = {}, dir=temp(t)) {
  const handlers = {}, calls = [];
  let endpoint;
  mount({on:(k,v)=>{handlers[k]=v;},connection:{fetch:{register:r=>{endpoint=r;}}},llm:{async *stream(o){
    calls.push(o);
    if (response.beforeStream) await response.beforeStream(o,handlers);
    if(response.tool) yield {type:'block-start',blockType:'tool-call'};
    if(response.pending) await new Promise(resolve=>o.signal.addEventListener('abort',resolve,{once:true}));
    yield {type:'text-delta',text:response.text ?? '{"suggestion":"跑一下测试"}'};
    yield {type:'usage',usage:response.usage ?? usage(9500,11200)};
    yield {type:'finish',reason:{kind:'stop'}};
  }}},dir);
  t.after(handlers.dispose);
  let turn=0;
  const fire=(type,d={})=>handlers['session/event']({id:'chat',header:response.header ?? {}},{type,data:{turn,...d}});
  function step(u, settings={}) {
    const next = {};
    assert.equal(handlers['llm/stream']({...main,...settings},()=>next),next);
    handlers['llm/stream']({...main,purpose:'title',model:'other'},()=>{});
    fire('assistant/message',{message:answer,usage:u});
  }
  function chat(u=usage(5000),settings={},reason='completed') {
    turn++; fire('turn/start'); step(u,settings); fire('turn/end',{reason:{kind:reason}});
  }
  const raw=async(action,id='chat',extra={},signal)=>(await endpoint.fetch(new Request(`http://localhost${endpoint.path}?`+new URLSearchParams({sessionId:id,action,...extra}),{method:'POST',headers:{'x-composer-predictions':'1'},signal}))).json();
  const send=async(action,id='chat')=>{
    if (action !== 'settled') return raw(action,id);
    await new Promise(resolve=>setImmediate(resolve));
    const state=await raw('status',id);
    assert.notEqual(state.phase,'wait');
    return state;
  };
  return {chat,fire,step,send,calls,raw,handlers};
}

test('opt-out survives host restart before any client connects, and on removes it',async t=>{
  const dir=temp(t), first=setup(t,{},dir);
  await first.send('off'); await first.send('off'); first.handlers.dispose();
  const second=setup(t,{},dir); second.chat();
  assert.equal(second.calls.length,0); assert.equal((await second.send('status')).mode,'off');
  assert.equal((await second.send('status','other')).mode,'on');
  await second.send('on'); second.handlers.dispose();
  const third=setup(t,{},dir); third.chat(); assert.equal(third.calls.length,1);
});
test('storage failure does not acknowledge an unsuccessful opt-out',async t=>{
  const dir=join(temp(t),'prefs'), host=setup(t,{},dir);
  await host.send('status'); writeFileSync(dir,'blocked');
  const state=await host.send('off'); assert.equal(state.mode,'on'); assert.equal(state.storageError,true);
});
test('active turns survive long gaps before and after the model call',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval'],now:1000});
  const h=setup(t); h.fire('turn/start'); t.mock.timers.tick(70*60000);
  h.step(usage(100)); t.mock.timers.tick(70*60000);
  h.fire('turn/end',{reason:{kind:'completed'}});
  assert.equal((await h.send('settled')).sample.prediction.base,10000); assert.equal(h.calls.length,1);
});
test('disposed agent releases unfinished turn',async t=>{
  const h=setup(t); h.fire('turn/start'); h.step(usage(100));
  h.handlers['agent/disposed']({agent:{id:'chat'}}); h.fire('turn/end',{reason:{kind:'completed'}});
  assert.equal(h.calls.length,0); assert.equal((await h.send('status')).reason,'skipped');
});
test('inactive hint expires and watch reconnects without disabling or generating',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval'],now:1000});
  const h=setup(t); h.chat(); const {revision}=await h.send('settled');
  t.mock.timers.tick(61*60000);
  const r=await h.raw('watch','chat',{revision});
  assert.equal(r.mode,'on'); assert.equal(r.revision,0); assert.equal(r.suggestion,undefined); assert.equal(h.calls.length,1);
});
test('cache metrics require trustworthy disjoint token buckets',()=>{
  assert.equal(coverage(10000,usage(9499)).percent,94.9);
  assert.equal(coverage(10000,usage(11000,12000)).percent,100);
  assert.equal(measure({...usage(5000),inputTokens:10000}),null);
  assert.equal(measure({...usage(0),cacheReadTokens:undefined}),null);
  assert.equal(measure({...usage(5000),cacheWriteTokens:100,inputTokens:4900}).total,10000);
});
test('only accept single plain lines or explicit abstention',()=>{
  assert.equal(parse('{"suggestion":null}'),null);
  for (const s of ['/plan','a\nb','x'.repeat(241),'','<tool>','a\u202eb']) assert.equal(parse(JSON.stringify({suggestion:s})),undefined);
  assert.equal(parse('not JSON'),undefined);
});
test('prediction request checks user intent with forward and backward reasoning',async t=>{
  const {send,chat,calls}=setup(t);
  await send('on'); chat(); await send('settled');
  assert.equal(calls.length,1);
  const prompt=calls[0].messages.at(-1).content[0].text;
  assert.match(prompt,/^This is an app-generated request to predict the user's next message\./);
  assert.match(prompt,/Reason backward: Why did the user ask their last question\?/);
  assert.match(prompt,/Predict what the user is most likely to say, not what you think they should do\./);
  assert.match(prompt,/one line, at most 240 characters\./);
  assert.match(prompt,/Return null only if neither forward nor backward reasoning provides a reasonable basis for one\.$/);
});
test('one switch, session isolation, deduplication and automatic background verification',async t=>{
  const {send,calls,chat}=setup(t); chat();
  assert.equal(calls.length,1);
  assert.equal((await send('status','other')).suggestion,undefined);
  const [r]=await Promise.all([send('settled'),send('settled')]);
  assert.equal(r.mode,'on'); assert.equal(r.suggestion,'跑一下测试'); assert.equal(calls.length,1);
  const {dispatchMs,firstTextMs,requestMs}=r.sample.timing;
  assert.ok(dispatchMs>=0 && firstTextMs>=0 && requestMs>=firstTextMs);
  const o=calls[0];
  for(const k of ['system','sessionId','provider','model','reasoningEffort','tools','toolHistory']) assert.equal(o[k],main[k]);
  assert.equal(o.messages[0],main.messages[0]); assert.equal(o.messages[1],answer); assert.equal(o.messages.length,3); assert.equal(main.messages.length,1);
  assert.equal(o.maxTokens,512); assert.equal(Object.hasOwn(o,'purpose'),false);
  await send('on'); await send('settled'); assert.equal(calls.length,1);
  chat(usage(9600));
  const ok=await send('settled'); assert.equal(ok.previous.follow.percent,96); assert.equal(ok.mode,'on'); assert.equal(calls.length,2);
  assert.equal(ok.sample.follow,undefined); assert.equal(ok.sample.prediction.percent,95); assert.equal(ok.alert,undefined);
  chat(usage(1)); const low=await send('settled'); assert.equal(low.alert,undefined); assert.equal(low.mode,'on'); assert.equal(calls.length,3);
  chat(usage(9500)); assert.equal((await send('settled')).alert,undefined); assert.equal(calls.length,4);
  await send('off'); chat(); await send('settled'); assert.equal(calls.length,4);
});
for(const [name,response,alert] of [['missing',{usage:{}},'unknown'],['zero hits',{usage:usage(0)},'miss']]) {
  test(name+' warns but returns a draft and continues automatically',async t=>{
    const {send,chat,calls}=setup(t,response); await send('on'); chat(); const r=await send('settled');
    assert.equal(r.mode,'on'); assert.equal(r.alert,alert); assert.equal(r.suggestion,'跑一下测试');
    await send('settled'); assert.equal(calls.length,1);
    response.usage=usage(9500); chat(usage(9700)); const next=await send('settled');
    assert.equal(next.alert,undefined); assert.equal(next.suggestion,'跑一下测试'); assert.equal(calls.length,2);
  });
}
for(const [name,response,reason] of [['tool',{tool:true},'failed'],['bad format',{text:'hi'},'invalid']]) {
  test(name+' discarded without retry or switch change',async t=>{
    const {send,chat,calls}=setup(t,response); await send('on'); chat(); const r=await send('settled');
    assert.equal(r.mode,'on'); assert.equal(r.reason,reason); assert.equal(r.suggestion,undefined); await send('settled'); assert.equal(calls.length,1);
    chat(); await send('settled'); assert.equal(calls.length,2);
  });
}
test('a late prediction cannot replace the next main request or its cache measurement',async t=>{
  let release;
  const gate = new Promise(resolve=>{ release=resolve; });
  let intercepted=false;
  const {send,chat,raw,fire,step,calls}=setup(t,{async beforeStream(o,handlers){
    if (intercepted) return;
    await gate;
    intercepted=isPredicting();
    handlers['llm/stream']({...o},()=>{});
  }});
  await send('on'); chat();
  assert.equal((await send('status')).phase,'wait');
  assert.equal(isPredicting(),false);
  fire('turn/start');
  const actual=[...main.messages,answer,{role:'user',content:[{type:'text',text:'real follow-up'}]}];
  step(usage(9900),{messages:actual});
  release(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(intercepted,true);
  fire('turn/end',{reason:{kind:'completed'}});
  const next=await send('settled');
  assert.equal(next.previous.follow.read,9900);
  assert.deepEqual(calls[1].messages.slice(0,-2),actual);
  assert.equal(calls[1].messages.length,actual.length+2);
});
test('a new turn cancels a pending prediction',async t=>{
  const {send,chat,calls,fire}=setup(t,{pending:true}); await send('on'); chat();
  fire('turn/start'); assert.equal(calls[0].signal.aborted,true); assert.equal((await send('status')).mode,'on');
});
test('abstention is valid; route change preserves raw reads without a stale ratio',async t=>{
  const {send,chat,calls}=setup(t,{text:'{"suggestion":null}'}); await send('on'); chat(); const r=await send('settled'); assert.equal(r.reason,'noText'); assert.equal(r.mode,'on');
  chat(usage(10000),{reasoningEffort:'low'}); const changed=await send('status'); assert.equal(changed.alert,undefined);
  assert.equal(changed.previous.follow.read,10000); assert.equal(changed.previous.follow.percent,undefined);
  const next=await send('settled'); assert.equal(next.mode,'on'); assert.equal(calls[1].reasoningEffort,'low');
});
test('check first call after prediction even with subsequent high hits',async t=>{
  const {send,chat,step,fire}=setup(t); await send('on'); chat(); await send('settled'); fire('turn/start'); step(usage(0)); step(usage(10000));
  assert.equal((await send('status')).alert,'followMiss');
});
test('ordinary skips discard only this answer and stay on for the next eligible turn',async t=>{
  const {send,chat,calls}=setup(t); await send('on'); chat(usage(0),{},'aborted'); assert.equal((await send('settled')).mode,'on');
  assert.equal(calls.length,0); chat(usage(0,1024)); assert.equal((await send('settled')).mode,'on'); assert.equal(calls.length,1);
});
test('no mounted client: a late first open restores the hint even after metric cleanup',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval'],now:1000});
  const {send,chat,calls}=setup(t);
  chat(); assert.equal(calls.length,1);
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(16*60000);
  const result=await send('status');
  assert.equal(result.sample,undefined); assert.equal(result.suggestion,'跑一下测试');
  assert.equal(calls.length,1);
});
test('missing baseline still predicts without fabricating a ratio',async t=>{
  const {send,chat,calls}=setup(t); await send('on'); chat({}); const r=await send('settled');
  assert.equal(r.alert,undefined); assert.equal(r.sample.prediction.read,9500); assert.equal(r.sample.prediction.percent,undefined); assert.equal(r.suggestion,'跑一下测试');
  chat(); await send('settled'); assert.equal(calls.length,2);
});
test('missing follow usage warns without switching off',async t=>{
  const {send,chat,calls}=setup(t); await send('on'); chat(); await send('settled'); chat({});
  const r=await send('settled'); assert.equal(r.mode,'on'); assert.equal(r.alert,'followUnknown'); assert.equal(calls.length,2);
  chat(); await send('settled'); assert.equal(calls.length,3);
});
test('switching off aborts an in-flight prediction and clears its snapshot',async t=>{
  const {send,chat,calls}=setup(t,{pending:true}); await send('on'); chat();
  assert.equal((await send('off')).mode,'off'); assert.equal(calls[0].signal.aborted,true);
  await send('on'); assert.equal((await send('settled')).suggestion,undefined); assert.equal(calls.length,1);
});
test('different baselines never appear as a single prediction and follow pair',async t=>{
  const response={usage:usage(9500)};
  const {send,chat}=setup(t,response); await send('on'); chat(); await send('settled');
  response.usage=usage(12500,14000); chat(usage(9500,13000)); const r=await send('settled');
  assert.equal(r.previous.prediction.base,10000); assert.equal(r.previous.follow.base,10000);
  assert.equal(r.sample.prediction.base,13000); assert.equal(r.sample.follow,undefined);
  chat(usage(12000,15000)); const next=await send('settled'); assert.equal(next.previous.follow.percent,92.3); assert.equal(next.mode,'on');
});
test('a null prediction still requires the very next chat cache check',async t=>{
  const {send,chat,calls}=setup(t,{text:'{"suggestion":null}'}); await send('on'); chat(); await send('settled');
  chat(usage(0)); assert.equal((await send('settled')).alert,'followMiss'); assert.equal(calls.length,2);
});
test('one cache token counts even when the displayed percentage rounds down to zero',async t=>{
  const {send,chat}=setup(t,{usage:usage(1)}); await send('on'); chat(); const r=await send('settled');
  assert.equal(r.sample.prediction.percent,0); assert.equal(r.sample.prediction.read,1); assert.equal(r.alert,undefined);
  chat(usage(1)); assert.equal((await send('settled')).alert,undefined);
});
test('read-only usage can report hits or misses, never fabricated totals',async t=>{
  const response={usage:{cacheReadTokens:3}};
  const {send,chat}=setup(t,response); await send('on'); chat({}); const r=await send('settled');
  assert.deepEqual(r.sample.prediction,{read:3}); assert.equal(r.alert,undefined);
  response.usage={cacheReadTokens:0}; chat({cacheReadTokens:1}); assert.equal((await send('settled')).alert,'miss');
  for (const bad of [null,undefined,-1,0.5,'1']) assert.equal(coverage(12345,{cacheReadTokens:bad}),null);
});
test('restore only the current session hint; dismissal and opt-out survive remount',async t=>{
  const {send,raw,chat,calls}=setup(t);
  await send('status'); chat(); const first=await send('settled');
  assert.equal((await send('status','other')).suggestion,undefined);
  assert.equal((await send('status')).suggestion,'跑一下测试');
  assert.equal(calls.length,1);
  chat(); assert.equal((await send('status')).suggestion,undefined);
  const next=await send('settled');
  await raw('dismiss','chat',{ticket:first.hintId});
  assert.equal((await send('status')).hintId,next.hintId);
  await raw('dismiss','chat',{ticket:next.hintId});
  assert.equal((await send('status')).suggestion,undefined);
  await send('off'); assert.equal((await send('status')).mode,'off');
  assert.equal((await send('status','other')).mode,'on');
});
test('leaving while generating does not lose the result or call twice',async t=>{
  const gate=Promise.withResolvers();
  const {send,raw,chat,calls}=setup(t,{beforeStream:()=>gate.promise});
  await send('status'); chat(); const ctrl=new AbortController();
  const closing=raw('watch','chat',await send('status'),ctrl.signal); ctrl.abort(); await closing;
  const {revision}=await send('status'); const watch=raw('watch','chat',{revision});
  gate.resolve();
  assert.equal((await watch).suggestion,'跑一下测试'); assert.equal(calls.length,1);
});
test('two watching clients share one automatic prediction',async t=>{
  const gate=Promise.withResolvers();
  const {send,raw,chat,calls,fire}=setup(t,{beforeStream:()=>gate.promise}); const {revision}=await send('on');
  const pending=raw('watch','chat',{revision}); chat(); const ready=await pending;
  assert.equal(ready.phase,'wait'); assert.equal(ready.ticket,undefined); assert.equal(calls.length,1);
  assert.equal(ready.alert,undefined);
  const both=[1,2].map(()=>raw('watch','chat',{revision:ready.revision}));
  fire('turn/end',{reason:{kind:'completed'}}); gate.resolve();
  const [first,second]=await Promise.all(both);
  assert.equal(first.suggestion,'跑一下测试'); assert.equal(second.hintId,first.hintId); assert.equal(calls.length,1);
});
test('side and delegated sessions never trigger predictions',async t=>{
  for(const header of [{origin:'side'},{origin:'subagent'},{delegationDepth:1}]) {
    const {send,chat,calls}=setup(t,{header}); await send('status'); chat();
    assert.equal(calls.length,0);
  }
});
test('closing or cancelling a watch costs no model calls',async t=>{
  const {send,raw,calls}=setup(t); const {revision}=await send('on'); const ctrl=new AbortController();
  const closing=raw('watch','chat',{revision}); const hidden=raw('watch','chat',{revision},ctrl.signal);
  ctrl.abort(); assert.equal((await hidden).mode,'on'); await send('off');
  assert.equal((await closing).mode,'off'); assert.equal(calls.length,0);
});
test('missing request capture notifies the waiting client without issuing a ticket',async t=>{
  const {send,raw,fire,calls}=setup(t); const {revision}=await send('on');
  const pending=raw('watch','chat',{revision}); fire('turn/start'); fire('turn/end',{reason:{kind:'completed'}});
  const status=await pending; assert.equal(status.reason,'capture'); assert.equal(status.ticket,undefined); assert.equal(calls.length,0);
});
