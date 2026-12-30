window.__ModuleLoader__.load({
  id: '@local/composer-predictions',
  factory(require) {
    const { createElement: h, Fragment, useState, useRef, useEffect, useLayoutEffect, useMemo } = require('react');
    const ns = 'local-composer-predictions', dock = 'conversation.input.dock', placeholder = 'conversation.input.placeholder';
    const strings = {
      zh: {
        cache:'累计命中', retry:'点击重试', keys:'Tab 填入草稿，Esc 忽略', cost:'后台预测也可能计费。',
        chat:'对话累计', last:'最近一轮', low:'命中低于 50%', more:'更早记录', warm:'预热中',
        wake:'点击唤醒，开启预测', sleep:'点击让小猫睡觉，关闭预测', dismiss:'忽略建议 (Esc)',
        title:'输入框预测', label:'预测', on:'开', off:'关', wait:'正在预测…', mismatch:'请重启 DSH 更新预测服务', accept:'按 Tab 键接受',
        hint:'从下一次回复起，在空输入框显示建议。每次预测额外调用一次当前模型，可能计费。',
        skipped:'本轮没有可预测的完整回复',
        storage:'无法读写预测开关，请检查本地存储',
        waiting:'等待下一次完整回复', reply:'等待回复结束',
        miss:'预测未命中缓存', followMiss:'后续主请求未命中缓存', capture:'未捕获主请求',
        hit:'命中', zero:'未命中', followUnknown:'无法核实后续主请求缓存', unknown:'无法核实预测缓存',
        dispatch:'调度', first:'首段文字', duration:'请求总耗时',
        invalid:'预测格式无效', timeout:'预测超过 30 秒',
        cancelled:'预测中断，缓存未核实', failed:'预测请求失败', connection:'无法连接预测服务',
        noText:'本轮没有明确建议', prediction:'预测请求', follow:'后续主请求', previous:'上一轮',
        fresh:'未命中输入', output:'输出', error:'草稿已变更，未插入',
      },
      en: {
        cache:'Overall hit rate', retry:'Click to retry', keys:'Tab to insert, Esc to dismiss', cost:'Background calls may incur charges.',
        chat:'Conversation', last:'Last turn', low:'Turns below 50%', more:'Earlier turns', warm:'Warming up',
        wake:'Wake up to enable predictions', sleep:'Put to sleep to disable predictions', dismiss:'Dismiss suggestion (Esc)',
        title:'Composer predictions', label:'Predict', on:'On', off:'Off', wait:'Predicting…', mismatch:'Restart DSH to update predictions', accept:'Press Tab to accept',
        hint:'Suggest text in the empty composer after the next reply. Each prediction adds a potentially billable call to this model.',
        skipped:'No completed text reply this turn',
        storage:'Cannot read or save prediction preference. Check local storage.',
        waiting:'Waiting for the next full reply', reply:'Waiting for this reply to finish',
        miss:'Prediction cache miss', followMiss:'Next chat cache miss', capture:'Chat request not captured',
        hit:'Hit', zero:'Miss', followUnknown:'Next chat cache unverified', unknown:'Prediction cache unverified',
        dispatch:'Dispatch', first:'First text', duration:'Total request',
        invalid:'Invalid prediction format', timeout:'Prediction exceeded 30 seconds',
        cancelled:'Interrupted before cache check', failed:'Prediction request failed', connection:'Cannot reach prediction service',
        noText:'No clear suggestion this time', prediction:'Prediction', follow:'Next chat call', previous:'Previous round',
        fresh:'Uncached input', output:'Output', error:'Draft changed. Nothing inserted',
      },
    };
    const css = `
      .lcp-rail{position:relative;display:flex;align-items:end;gap:8px;pointer-events:none;z-index:3;font-size:14px;line-height:20px;min-width:0;width:calc(100% - 16px);max-width:660px;margin:0 auto -7px;padding-block-start:12px}
      .lcp-rail button{pointer-events:auto;cursor:pointer;display:flex;align-items:center;justify-content:center;background:none;border:0;color:inherit;padding:0;font:inherit;border-radius:9px}
      .lcp-rail::before{content:'';position:absolute;z-index:-1;inset:0 -12px 7px;pointer-events:none;background:linear-gradient(transparent,var(--dsw-alias-bg-base) 10px)}
      .lcp-rail button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
      .lcp-rail button:disabled{cursor:wait;opacity:.7}
      .lcp-rail .lcp-toggle{flex:0 0 76px;height:42px;transform:translateY(6px)}
      .lcp-toggle>svg{width:76px;height:42px;pointer-events:none;overflow:visible}
      .lcp-pop{position:absolute;bottom:calc(100% - 6px);left:0;width:min(292px,100%);pointer-events:auto;padding-bottom:10px;z-index:4}
      .lcp-panel{box-sizing:border-box;max-height:55vh;overflow:auto;overscroll-behavior:contain;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary) 16%,transparent);border-radius:12px;padding:12px 15px;font-size:13px;line-height:20px;white-space:normal;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
      .lcp-panel header,.lcp-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
      .lcp-panel strong,.lcp-row span:last-child,.lcp-panel summary{color:var(--dsw-alias-label-primary)}
      .lcp-panel strong{font-size:14px;font-weight:600}
      .lcp-panel header{margin-bottom:6px;font-size:12px}
      .lcp-panel summary{cursor:pointer;padding:3px 0}
      .lcp-panel details{margin-top:8px;border-top:1px solid color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent);padding-top:4px}
      .lcp-panel small{display:block;font-size:12px;line-height:18px;margin-top:4px}
      .lcp-row span:last-child{text-align:right}
      /* Crop only below the ledge. Tilted ears and accents need headroom. */
      .lcp-head-window{clip-path:inset(-18px -8px 10px -8px) view-box}
      .lcp-note{--paper:color-mix(in srgb,#f6c28c 10%,var(--dsw-alias-bg-layer-1));--ink:color-mix(in srgb,#a6532d 32%,var(--dsw-alias-label-primary));position:relative;display:flex;min-width:0;align-items:center;background:var(--paper);color:var(--ink);border-radius:14px;margin-bottom:3px;pointer-events:auto}
      .lcp-note{--rim:color-mix(in srgb,#f6c28c 38%,var(--paper));box-shadow:0 0 0 1px var(--rim)}
      .lcp-note::before,.lcp-note::after{content:'';position:absolute;pointer-events:none;clip-path:polygon(100% 0,100% 100%,0 100%)}
      .lcp-note::before{left:-9px;bottom:6px;width:14px;height:13px;background:var(--rim)}
      .lcp-note::after{left:-6.5px;bottom:7px;width:12px;height:11px;background:var(--paper)}
      .lcp-note .lcp-fill{min-width:0;padding:7px 2px 7px 13px;gap:10px}
      .lcp-fill span,.lcp-issue{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .lcp-fill kbd{font:inherit;font-size:12px;line-height:20px;padding:0 6px;background:var(--dsw-alias-bg-layer-1);border-radius:5px;color:var(--ink)}
      .lcp-note .lcp-close{flex:none;width:32px;height:32px;color:var(--dsw-alias-label-secondary);font-size:18px}
      .lcp-note button:hover{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 32%,transparent)}
      .lcp-issue{color:var(--dsw-alias-state-error-primary);margin-bottom:6px}
      .lcp-hint{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
      .lcp-face{transform-origin:60px 54px;transition:transform .25s cubic-bezier(.2,.8,.2,1)}
      .lcp-paws{transition:opacity .15s ease-out}
      [data-cat=sleep] .lcp-face{transform:translateY(6px) rotate(4deg)}
      [data-cat=look] .lcp-face{transform:rotate(12deg)}
      [data-cat=hover] .lcp-face{transform:translateY(-3px) rotate(-7deg)}
      [data-cat=typing] .lcp-face{transform:translateY(39px)}
      [data-cat=typing] .lcp-paws{opacity:0}
      [data-cat=dismiss] .lcp-face{transform:translateY(4px) rotate(-5deg)}
      @keyframes lcp-in{from{opacity:0;transform:translate(-5px,3px) scale(.97)}}
      @keyframes lcp-float{50%{transform:translateY(-4px)}}
      @keyframes lcp-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.08)}}
      @keyframes lcp-ear{12%,35%{transform:rotate(-9deg)}0%,24%,48%,100%{transform:none}}
      @keyframes lcp-heart{0%{transform:scale(.2)}35%{transform:scale(1.12)}100%{transform:translateY(-6px);opacity:0}}
      @keyframes lcp-yawn{0%,100%{transform:scaleY(.2)}45%,65%{transform:scaleY(1.12)}}
      .lcp-eyes,.lcp-heart,.lcp-yawn,.lcp-ear{transform-box:fill-box;transform-origin:center}
      @media(prefers-reduced-motion:no-preference){
        .lcp-note,.lcp-mark{animation:lcp-in .22s ease-out}
        .lcp-note{transform-origin:left bottom}
        .lcp-eyes{animation:lcp-blink 5.6s infinite}
        [data-cat=wait] .lcp-ear{transform-origin:bottom;animation:lcp-ear 1.6s infinite}
        .lcp-dot,[data-cat=sleep] .lcp-mark,[data-cat=ready] .lcp-mark{animation:lcp-float 1.6s ease-in-out infinite}
        [data-cat=sleep] .lcp-mark{animation-duration:3s}
        .lcp-heart{animation:lcp-heart 1.1s ease-out both}
        .lcp-yawn{animation:lcp-yawn 1.65s ease-in-out}
      }
      @media(prefers-reduced-motion:reduce){.lcp-face,.lcp-paws{transition:none}}
      @media(max-width:550px){.lcp-rail{gap:4px}.lcp-fill kbd{display:none}}`;

    function Cat({pose, warning}) {
      const ink='#54464c', cream='#fffcf1', pink='#ffb9b4', orange='#f6c28c', blue='#6386c6';
      const path=(d,fill='none',stroke=ink,strokeWidth=2.3,props={})=>h('path',{d,fill,stroke,strokeWidth,...props});
      const oval=(cx,cy,rx,ry,fill,props={})=>h('ellipse',{cx,cy,rx,ry,fill,...props});
      const group=(className,...kids)=>h('g',{className},...kids);
      const star=()=>path('M9 12 Q10 20 16 21 Q10 22 9 30 Q8 22 2 21 Q8 20 9 12','#efad49','none');
      const sad=pose==='dismiss', up=pose==='look'||pose==='hover', bright=pose==='ready'||pose==='hover';
      const closed=pose==='sleep'||pose==='yawn';
      function eye(x){
        if(closed||pose==='accept')return path(`M${x-5} 39 q5 ${closed?7:-9} 10 0`,'none',ink,2.7);
        if(sad)return group('',path(x<60?'M39 40l9 -4':'M81 40l-9 -4'),oval(x,41,2.6,3,ink));
        const y=up?34:39;
        return group('',oval(x,y,bright?4.6:3.4,bright?5.5:4.3,ink),oval(x+1,y-1.3,1.35,1.35,'white'),bright&&oval(x-1,y+2,1,1,'white'));
      }
      const marks={
        sleep:path('M101 21h7l-7 8h7 M110 7h9l-9 10h9','none','#7084a4',2.7),
        look:path('M109 7l4 -8 M114 13l8 -4','none',blue,3),
        wait:[0,1,2].map(i=>oval(102+i*8,17,3,3,blue,{key:i,className:'lcp-dot',opacity:1-i*.2,style:{animationDelay:`${i*.17}s`}})),
        ready:star(),hover:star(),
        accept:path('M108 25 C82 9 102 0 108 10 C115 0 133 9 108 25','#f98d9d','none',0,{className:'lcp-heart'}),
        typing:path('M51 28v6 M60 28v6 M69 28v6','none','#8ba1be',2.8),
        yawn:path('M109 30c12 -10 17 3 8 4c9 2 6 14 -8 7','none','#91a9c9',2.6),
      };
      return h('svg',{viewBox:'0 0 120 70','aria-hidden':true,strokeLinecap:'round',strokeLinejoin:'round'},
        group('lcp-head-window',
          group('lcp-face',
            path('M28 71 Q8 49 23 29 Q35 12 60 14 Q85 12 97 29 Q112 49 92 71Z',cream),
            group('lcp-ear',path(sad?'M22 31Q1 28 46 15':'M22 31Q19 5 26 4Q30 3 46 15',orange),
              path(sad?'M20 27L32 20L27 29Z':'M26 24L27 10L39 18Z',pink,'none'),path('M22 31Q37 33 46 15',orange,'none')),
            path(sad?'M74 15Q119 28 98 31':'M74 15Q90 3 94 4Q101 5 98 31',cream),
            path(sad?'M100 27L88 20L93 29Z':'M94 24L93 10L81 18Z',pink,'none'),
            path('M54 17v4 M60 16v4 M66 17v4','none',orange,3.4),
            oval(35,47,6,3.3,pink),oval(85,47,6,3.3,pink),
            path('M12 43l13 3 M12 53l13 -2 M108 43l-13 3 M108 53l-13 -2','none',ink,1.7),
            group(closed||sad||pose==='accept'?'':'lcp-eyes',eye(44),eye(76)),
            pose==='yawn'?group('lcp-yawn',oval(60,49,6,9,'#904e51',{stroke:ink,strokeWidth:2}),oval(60,53,4,3,pink)):
            pose==='look'||pose==='warn'?oval(60,46,2.8,3,ink):sad?path('M55 50q5 -5 10 0'):
            group('',oval(60,44,2.2,1.6,ink),path('M54 46q3 6 6 -1q3 7 6 1','none',ink,2))),
          group('lcp-mark',marks[pose])),
        group('lcp-paws',...[34,86].map(x=>h('g',{key:x},oval(x,61,10,8,cream,{stroke:ink,strokeWidth:2}),path(`M${x-2} 65v3m5 -3v3`,'none','#b09786',1.3)))),
        warning&&h('g',{transform:['wait','accept','look','sleep'].includes(pose)?'translate(-102 -6)':'translate(6 -6)'},oval(108,14,11,11,'#ffcc62'),path('M108 8v7m0 5v.1','none','#684326',3)));
    }

    function Hint({ matched }) {
      const ref = useRef(null);
      useLayoutEffect(() => {
        const marker = ref.current, doc = marker.ownerDocument;
        function key(e) {
          if (e.defaultPrevented || e.repeat || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
          if (e.key !== 'Tab' && e.key !== 'Escape') return;
          const labels = e.target.getAttribute?.('aria-labelledby')?.split(/\s+/);
          if (!e.target.isContentEditable || !labels?.some(id => doc.getElementById(id)?.contains(marker))) return;
          e.preventDefault(); e.stopPropagation();
          if (e.key === 'Tab') matched.accept(); else matched.dismiss();
        }
        doc.addEventListener('keydown', key, true);
        return () => doc.removeEventListener('keydown', key, true);
      }, [matched]);
      return h('span', {ref, className:'lcp-hint'}, h('span', null, matched.text), h('kbd', null, matched.label));
    }

    async function request(sessionId, action, signal, extra = {}) {
      const params = new URLSearchParams({sessionId, action, ...extra});
      const response = await fetch('/api/local-composer-predictions?' + params, {
        method:'POST', headers:{'x-composer-predictions':'1'}, credentials:'same-origin', cache:'no-store', redirect:'error', signal,
      });
      if (!response.ok) throw Error('request');
      return response.json();
    }

    function turnSummary(nodes) {
      const tails=[];
      for (const node of nodes) if(node.kind==='turn-tail') tails.push(node.data);
      tails.sort((a,b)=>a.seq-b.seq);
      const lows=[];
      for(let i=tails.length-1;i>=3;i--){
        const rate=cacheRatio(tails[i].tokenUsage);
        if(belowHalf(rate)) lows.push({turn:i+1,rate});
      }
      return {count:tails.length,usage:tails.at(-1)?.tokenUsage,lows};
    }
    function cacheRatio(u) {
      const read=u?.cacheReadTokens, fresh=u?.uncachedInputTokens, write=u?.cacheWriteTokens??0;
      const total=read+fresh+write;
      return [read,fresh,write].every(n=>Number.isFinite(n)&&n>=0)&&total>0 ? read/total : null;
    }
    function belowHalf(rate) { return rate!=null && rate<0.5; }
    function sampleLow(m) { return m?.base>0 && m.read!=null && belowHalf(m.read/m.base); }
    function cacheStatus(count,chat,last,prediction,follow,alert) {
      const warm=count<4;
      const sources=[belowHalf(chat)&&'chat',belowHalf(last)&&'last',sampleLow(prediction)&&'prediction',sampleLow(follow)&&'follow'].filter(Boolean);
      return {warm,sources,warning:!warm && (!!alert || sources.length>0)};
    }
    function restoreComposer(button) {
      const doc = button.ownerDocument;
      if (doc.hidden || !doc.hasFocus() || !button.getClientRects().length) return;
      const seat = button.closest('[data-composer-seat]');
      const active = doc.activeElement;
      if (!seat || (active && active !== doc.body && active !== button)) return;
      if (doc.querySelector('dialog[open], [aria-modal="true"]') || doc.getSelection()?.isCollapsed === false) return;
      // InputActions does not expose focus. Never choose between visible split panes.
      if (active !== button && Array.from(doc.querySelectorAll('[data-composer-seat]')).some(other =>
        other !== seat && other.getClientRects().length)) return;
      const editor = seat.querySelector('[data-input-scroll] [contenteditable="true"][data-phase]');
      if (editor?.getClientRects().length && !editor.closest('[inert], [aria-hidden="true"], [aria-disabled="true"]')) {
        editor.focus({preventScroll:true});
      }
    }
    function Control({ sessionId, t, useSession, useInput, inputActions, slots, useChat, useProjection, useMobile }) {
      const running = useSession(s => s.running);
      const mobile = useMobile();
      const snapshotNodes=useChat(s=>s.nodes.values());
      const turns=useMemo(()=>turnSummary(snapshotNodes),[snapshotNodes]);
      const chat=cacheRatio(useProjection('tokenUsage'));
      const last=cacheRatio(turns.usage);
      const blocked = useSession(s => !!(s.pendingSubmissions?.length || s.subagent || s.removed || s.lastAgentError));
      const input = useInput(s => s);
      const draft = !!(input.draft || input.attachmentIds.length || input.occurrences.length || input.queue?.length);
      const empty = !blocked && !draft && input.phase === 'plain';
      const [state, update] = useState({mode:'off'}), [action, setAction] = useState('status');
      const [hint, setHint] = useState(null), [error, report] = useState(null);
      const anchor = useRef(null), task = useRef(null), latest = useRef({});
      const {mode, reason, alert, sample, previous} = state;
      const {prediction, follow} = sample || {};
      const {warm,warning}=cacheStatus(turns.count,chat,last,prediction,follow,alert);
      const on = mode === 'on';
      const wasRunning = useRef(running);
      useEffect(() => {
        const finished = wasRunning.current && !running;
        wasRunning.current = running;
        if (!finished || mobile || !empty || !on) return;
        const button = anchor.current, win = button.ownerDocument.defaultView;
        const frame = win.requestAnimationFrame(() => restoreComposer(button));
        return () => win.cancelAnimationFrame(frame);
      }, [running, mobile, empty, on]);
      function cancel() { task.current?.abort(); task.current = null; }
      async function send(kind, ticket) {
        cancel();
        const ctrl = task.current = new AbortController();
        ctrl.kind = kind;
        setAction(kind); report(null);
        if (kind !== 'status') setHint(null);
        try {
          let result = await request(sessionId, kind, ctrl.signal, ticket ? {ticket} : {});
          // The Client can reload just before the Host during a profile update.
          if (kind === 'status' && result.protocol !== 6) {
            await new Promise(resolve => setTimeout(resolve, 1200));
            if (task.current !== ctrl) return;
            result = await request(sessionId, 'status', ctrl.signal);
          }
          const {suggestion, ...data} = result;
          if (task.current !== ctrl) return;
          if (data.protocol !== 6) { update({mode:'off'}); report('mismatch'); setHint(null); return; }
          update(data);
          if (data.storageError) report('storage');
          if (data.mode !== 'on') setHint(null);
          else setHint(suggestion || null);
        } catch {
          if (task.current === ctrl) { report('connection'); setHint(null); }
        } finally {
          if (task.current === ctrl) { task.current = null; setAction(null); }
        }
      }
      useEffect(() => {
        send('status');
        return () => {
          if (task.current?.kind === 'status') cancel();
          else task.current = null;
        };
      }, []);
      useEffect(() => {
        if (error !== 'connection' || on || action) return;
        const id = setTimeout(() => send('status'), 3000);
        return () => clearTimeout(id);
      }, [error, on, action]);
      useLayoutEffect(() => {
        // A suggestion belongs to the turn, not to a particular draft revision.
        if (on && !running) return;
        setHint(null);
      }, [on, running]);
      useLayoutEffect(() => { latest.current = {on, running}; });
      useEffect(() => {
        if (running || !on || action) return;
        const doc = anchor.current.ownerDocument;
        let revision = state.revision, watcher, timer;
        function stop() {
          watcher?.abort();
          clearTimeout(timer);
        }
        function visible() {
          return doc.visibilityState === 'visible' && !task.current && latest.current.on && !latest.current.running;
        }
        async function watch() {
          stop();
          if (!visible()) return;
          watcher = new AbortController();
          const signal = watcher.signal;
          try {
            // Visibility gates only the subscription, never generation.
            const data = await request(sessionId, 'watch', signal, {revision});
            if (signal.aborted || !visible()) return;
            if (data.protocol !== 6) { update({mode:'off'}); report('mismatch'); return; }
            revision = data.revision;
            report(old => data.storageError ? 'storage' : old === 'connection' ? null : old);
            update(data);
            setHint(data.suggestion || null);
            if (data.mode !== 'on') return;
            timer = setTimeout(watch, 50);
          } catch {
            if (!signal.aborted && visible()) {
              revision = -1; // Get an immediate snapshot on recovery, not another 25s wait.
              report('connection'); timer = setTimeout(watch, 3000);
            }
          }
        }
        watch();
        doc.addEventListener('visibilitychange', watch);
        return () => { stop(); doc.removeEventListener('visibilitychange', watch); };
      }, [running, on, action]);
      const [hover,setHover] = useState(false), [reaction,react] = useState(null);
      const [panelOpen,setPanelOpen] = useState(false);
      const visibleHint = on && !running && empty && hint;
      const phase = running && on ? 'reply' : state.phase;
      const base = !on ? 'sleep' : input.draft ? 'typing' : phase==='reply' ? 'look' : phase==='wait' ? 'wait' : visibleHint ? 'ready' : warning ? 'warn' : 'idle';
      const pose = !on ? 'sleep' : reaction || (hover ? 'hover' : base);
      useEffect(() => {
        if (!reaction) return;
        const id=setTimeout(()=>react(null),reaction==='yawn'?1650:1100);
        return ()=>clearTimeout(id);
      },[reaction]);
      useEffect(() => {
        if(!on || running || (reaction==='yawn' && (hover || draft))) react(null);
      },[on,running,hover,draft,reaction]);
      useEffect(() => {
        if (!on || draft || running || hover || reaction || phase==='wait') return;
        const doc=anchor.current.ownerDocument;
        let timer;
        function reset(){
          clearTimeout(timer);
          if(!doc.hidden) timer=setTimeout(()=>react('yawn'),90000);
        }
        const events=['keydown','pointerdown','pointermove','visibilitychange','wheel'];
        for(const name of events)doc.addEventListener(name,reset,{passive:true});
        reset();
        return ()=>{clearTimeout(timer);for(const name of events)doc.removeEventListener(name,reset)};
      },[on,draft,running,hover,reaction,phase,hint]);
      function accept() {
        const inserted = inputActions.insertText(hint, {start:0,end:0,draftRev:input.draftRev});
        report(inserted ? null : 'error');
        if(inserted)react('accept');
      }
      function dismiss(){ react('dismiss'); send('dismiss',state.hintId); }
      useLayoutEffect(() => {
        if (!visibleHint) return;
        const item = {text:hint, label:t('accept'), accept, dismiss};
        return slots.inject(placeholder, () => slots.register({name:placeholder, select:o => o.sessionId === sessionId ? item : null}, Hint));
      }, [hint, state.hintId, on, running, empty, input.draftRev]);
      const pct=r=>r==null?'—':r>0&&r<.001?'<0.1%':r<.5&&r>=.4995?'<50%':`${Number((100*r).toFixed(1))}%`;
      const retry=error==='mismatch'||error==='connection';
      const command=t(retry?'retry':on?'sleep':'wake');
      const status=error || reason || (on && (visibleHint?'keys':phase));
      const notice=on && alert && t(alert);
      const row=(label,value)=>h('div',{className:'lcp-row',key:label},h('span',null,label),h('span',null,value));
      const record=({turn,rate})=>row(`#${turn}`,pct(rate));
      const nextCall=sample?.pending?previous?.follow:follow;
      const leave=useRef(null), enter=useRef(null);
      function cancelTimers(){clearTimeout(enter.current);clearTimeout(leave.current)}
      function open(){cancelTimers();setPanelOpen(true)}
      function delayOpen(){cancelTimers();setHover(true);if(!panelOpen)enter.current=setTimeout(open,3000)}
      function close(){cancelTimers();setPanelOpen(false)}
      function delayClose(){cancelTimers();if(panelOpen)leave.current=setTimeout(close,160)}
      useEffect(()=>cancelTimers,[]);
      useEffect(()=>{
        if(!hover && !panelOpen)return;
        const doc=anchor.current.ownerDocument;
        const escape=e=>{if(e.key==='Escape'){if(e.target.closest?.('.lcp-pop'))anchor.current.focus();close()}};
        doc.addEventListener('keydown',escape);
        return ()=>doc.removeEventListener('keydown',escape);
      },[hover,panelOpen]);
      const pop=panelOpen && h('div',{className:'lcp-pop',onMouseEnter:open,onMouseLeave:delayClose,onFocus:open,onBlur:delayClose},
        h('div',{className:'lcp-panel'},
          h('header',null,h('strong',null,t('label')+' · '+t(mode)),retry?t('retry'):on && warm?t('warm'):null),
          (error || reason || notice) && h('div',null,error||reason?t(error||reason):notice),
          on && h(Fragment,null,
            chat!=null && row(t('cache'),pct(chat)),
            last!=null && row(`${t('last')} #${turns.count}`,pct(last)),
            prediction?.percent!=null && row(t('prediction'),pct(Math.min(1,prediction.read/prediction.base))),
            nextCall?.percent!=null && row(t('follow'),pct(Math.min(1,nextCall.read/nextCall.base))),
            !warm && row(t('low'),turns.lows.length),
            turns.lows.slice(0,5).map(record),
            turns.lows.length>5 && h('details',null,h('summary',null,t('more')),turns.lows.slice(5).map(record)))));
      return h(Fragment,null,h('style',null,css),
        h('div',{className:'lcp-rail','data-cat':pose},
          h('button',{type:'button',ref:anchor,className:'lcp-toggle',role:'switch','aria-checked':on,'aria-label':t('title'),
            'aria-description':[command,status && t(status),notice,on?t('cost'):t('hint')].filter(Boolean).join(' '),disabled:action==='on'||action==='off'||action==='status',
            onMouseDown:e=>{if(e.button===0 && e.currentTarget.ownerDocument.activeElement?.isContentEditable)e.preventDefault()},
            onMouseEnter:delayOpen,onMouseLeave:()=>{setHover(false);delayClose()},onFocus:e=>{if(e.currentTarget.matches(':focus-visible'))open()},onBlur:delayClose,
            onClick:()=>{close();send(retry?'status':on?'off':'on')}},h(Cat,{pose,warning:on && warning})),
          pop,
          visibleHint && h('div',{className:'lcp-note',key:state.hintId,onMouseDown:e=>e.preventDefault()},
            h('button',{type:'button',className:'lcp-fill',title:hint+'\n'+t('accept'),onClick:accept},h('span',null,hint),h('kbd',null,'Tab')),
            h('button',{type:'button',className:'lcp-close',title:t('dismiss'),'aria-label':t('dismiss'),onClick:dismiss},'×')),
          error && h('span',{className:'lcp-issue',role:'status'},t(error))));
    }
    return {inject:['slots','locale'],apply(ctx) {
      ctx.effect(() => ctx.locale.register(ns, strings));
      ctx.slots.inject(dock, () => ctx.slots.register({name:dock,id:ns,order:-10,locale:ns}, props => h(Control,{...props,slots:ctx.slots,key:props.sessionId})));
    }};
  },
});
