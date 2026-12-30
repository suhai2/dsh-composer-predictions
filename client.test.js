import test from 'node:test';
import assert from 'node:assert/strict';

// Run the actual dock component with isolated hooks, timers and transport.
test('watch recovery clears the connection error; switching off hides low cache warnings',async t=>{
  let plugin,render,index,effects,attempt=0,running=false;
  const state=[],timers=[],doc={visibilityState:'visible',addEventListener(){},removeEventListener(){}};
  const react={
    createElement:(type,props,...children)=>({type,props,children}),useMemo:f=>f(),
    useState(initial){
      const k=index++; if(!(k in state)) state[k]=initial;
      return [state[k],v=>{state[k]=typeof v==='function'?v(state[k]):v}];
    },
    useRef(v){return state[index++]??={current:v}},
    useEffect(f,deps){effects.push({f,deps})},useLayoutEffect(f){effects.push({f})},
  };
  globalThis.window={__ModuleLoader__:{load:o=>{plugin=o.factory(()=>react)}}};
  t.after(()=>{delete globalThis.window});
  await import('./client.js');
  plugin.apply({effect(){},slots:{inject:(n,f)=>f(),register:(o,f)=>{render=f}}});
  const usage={cacheReadTokens:0,uncachedInputTokens:100};
  const nodes=Array.from({length:4},(_,seq)=>({kind:'turn-tail',data:{seq,tokenUsage:usage}}));
  function draw(){
    index=0; effects=[];
    const el=render({sessionId:'chat',t:x=>x,useMobile:()=>false,useSession:f=>f({running}),useChat:f=>f({nodes}),
      useInput:f=>f({attachmentIds:[],occurrences:[],phase:'plain'}),useProjection:()=>usage});
    const rail=el.type(el.props).children[1];
    rail.children[0].props.ref.current={ownerDocument:doc};
    return rail;
  }
  t.mock.method(globalThis,'setTimeout',(f,ms)=>timers.push({f,ms}));
  t.mock.method(globalThis,'clearTimeout',id=>{if(timers[id-1])timers[id-1].cancelled=true});
  let retry;
  t.mock.method(globalThis,'fetch',async url=>{
    const q=new URL(url,'http://localhost').searchParams;
    if(++attempt===2)throw Error('offline');
    if(attempt===3)retry=q.get('revision');
    return {ok:true,json:async()=>({protocol:6,mode:q.get('action')==='off'?'off':'on',revision:1,suggestion:attempt===3?'ready':null})};
  });
  draw(); effects.forEach(({f})=>f()); await new Promise(setImmediate);
  draw(); effects.filter(e=>e.deps?.length!==0).forEach(({f})=>f()); await new Promise(setImmediate);
  assert.equal(draw().children[3].children[0],'connection');
  await timers.find(x=>x.ms===3000).f();
  const rail=draw(),button=rail.children[0];
  assert.equal(retry,'-1'); assert.equal(rail.children[3],null); assert.ok(rail.children[2]);
  assert.equal(button.children[0].props.warning,true);
  let focused=0;
  const editor={getClientRects:()=>[{}],closest:()=>null,focus:opts=>{assert.equal(opts.preventScroll,true); focused++}};
  const seat={querySelector:()=>editor};
  Object.assign(doc,{hasFocus:()=>true,body:{},querySelector:()=>null,getSelection:()=>null,querySelectorAll:()=>[seat],
    defaultView:{requestAnimationFrame:f=>f()}});
  function transition(value){
    running=value;
    const ref=draw().children[0].props.ref;
    Object.assign(ref.current,{closest:()=>seat,getClientRects:()=>[{}]});
    effects.find(e=>e.deps?.length===4).f();
  }
  doc.activeElement=doc.body;
  transition(false); transition(true); assert.equal(focused,0);
  transition(false); assert.equal(focused,1);
  doc.activeElement={tagName:'INPUT'};
  transition(true); transition(false); assert.equal(focused,1);
  doc.activeElement=doc.body; doc.hidden=true;
  transition(true); transition(false); assert.equal(focused,1);
  doc.hidden=false;
  button.props.onMouseEnter();
  const first=timers.at(-1);
  assert.equal(first.ms,3000);
  assert.equal(draw().props['data-cat'],'hover');
  assert.equal(draw().children[1],false);
  button.props.onMouseLeave();
  assert.notEqual(draw().props['data-cat'],'hover');
  assert.equal(first.cancelled,true);
  button.props.onMouseEnter();
  assert.equal(timers.at(-1).ms,3000);
  timers.at(-1).f();
  nodes.push({kind:'turn-tail',data:{seq:5}},
    {kind:'turn-tail',data:{seq:4,tokenUsage:{cacheReadTokens:50,uncachedInputTokens:50}}},
    {kind:'turn-tail',data:{seq:6,tokenUsage:{cacheReadTokens:12,uncachedInputTokens:88}}});
  const panel=draw().children[1].children[0];
  const rows=panel.children.at(-1).children;
  assert.equal(rows[4].children[1].children[0],2);
  assert.deepEqual(rows[5].map(row=>row.children.map(c=>c.children[0])),[['#7','12%'],['#4','0%']]);
  button.props.onClick(); await new Promise(setImmediate);
  const off=draw().children[0];
  assert.equal(off.props['aria-checked'],false); assert.equal(off.children[0].props.warning,false);
  assert.equal(off.props.title,undefined);
  assert.doesNotMatch(off.props['aria-description'],/low|guard|rule/);
  off.props.onMouseEnter();
  assert.equal(draw().children[1],false);
  timers.at(-1).f();
  assert.equal(draw().children[1].props.className,'lcp-pop');
  assert.doesNotMatch(JSON.stringify(draw().children[1]),/low|guard|rule|details/);
});
