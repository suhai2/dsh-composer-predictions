window.__ModuleLoader__.load({
  id: '@local/composer-predictions',
  factory(require) {
    const { createElement: h, Fragment, useState, useRef, useEffect, useLayoutEffect } = require('react');
    const ns = 'local-composer-predictions', right = 'conversation.input.right', placeholder = 'conversation.input.placeholder';
    const strings = {
      zh: {
        title:'输入框预测', label:'预测', on:'开', off:'关', wait:'正在预测…', mismatch:'请重启 DSH 更新预测服务', accept:'按 Tab 键接受',
        hint:'从下一次回复起，在空输入框显示建议。每次预测额外调用一次当前模型，可能计费。',
        help:'切走后仍会在后台预测，可能计费。Tab 填入草稿，Esc 忽略，不自动发送。', guard:'缓存读取为 0 或读数缺失时变黄，预测继续。部分命中仍可能计费。',
        skipped:'本轮没有可预测的完整回复',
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
        title:'Composer predictions', label:'Predict', on:'On', off:'Off', wait:'Predicting…', mismatch:'Restart DSH to update predictions', accept:'Press Tab to accept',
        hint:'Suggest text in the empty composer after the next reply. Each prediction adds a potentially billable call to this model.',
        help:'Background predictions may incur charges even when away. Tab inserts a draft. Esc dismisses. Nothing is sent automatically.', guard:'Amber means zero cache reads or missing readings. Predictions continue. Partial hits may still incur charges.',
        skipped:'No completed text reply this turn',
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
      button.lcp-toggle{display:inline-flex;align-items:center;gap:6px;height:28px;padding:4px 6px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;white-space:nowrap;cursor:pointer}
      .lcp-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
      .lcp-toggle[aria-checked=true]{color:var(--dsw-alias-brand-primary)}
      .lcp-toggle[data-warning=true]{color:var(--dsw-alias-state-warn-primary)}
      .lcp-toggle:disabled{opacity:.6;cursor:default}
      .lcp-track{width:24px;height:14px;border-radius:8px;box-sizing:border-box;padding:2px;background:currentColor;flex:none}
      .lcp-track:after{content:'';display:block;width:10px;height:10px;border-radius:50%;background:var(--dsw-alias-bg-layer-1)}
      .lcp-toggle[aria-checked=true] .lcp-track:after{transform:translateX(10px)}
      .lcp-issue{color:var(--dsw-alias-state-error-primary);max-width:12em;overflow:hidden;text-overflow:ellipsis}
      :has(>[contenteditable]+[id] .lcp-hint){display:grid;grid-template-columns:minmax(0,1fr)}
      [contenteditable]:has(+[id] .lcp-hint){grid-area:1/1;min-width:0}
      [contenteditable]+[id]:has(.lcp-hint){position:static;grid-area:1/1;min-width:0;margin:4px 8px 0 14px;white-space:normal;overflow:visible;text-overflow:clip}
      .lcp-hint{white-space:normal;overflow-wrap:anywhere;color:inherit}
      .lcp-hint span{white-space:pre-wrap;overflow-wrap:anywhere}
      .lcp-hint kbd{display:inline-block;margin-inline-start:8px}
      .lcp-hint kbd{flex:none;font:inherit;font-size:.86em;line-height:1.5;background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:0 5px;white-space:nowrap}
      @media(max-width:800px){.lcp-issue{max-width:6em}}`;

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

    function Control({ sessionId, t, useSession, useInput, inputActions, slots }) {
      const running = useSession(s => s.running);
      const blocked = useSession(s => !!(s.pendingSubmissions?.length || s.subagent || s.removed || s.lastAgentError));
      const input = useInput(s => s);
      const draft = !!(input.draft || input.attachmentIds.length || input.occurrences.length || input.queue?.length);
      const empty = !blocked && !draft && input.phase === 'plain';
      const [state, update] = useState({mode:'off'}), [action, setAction] = useState('status');
      const [hint, setHint] = useState(null), [error, report] = useState(null);
      const anchor = useRef(null), task = useRef(null), latest = useRef({});
      const {mode, reason, alert, sample, previous} = state;
      const {prediction, follow} = sample || {};
      const on = mode === 'on';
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
            update(data);
            setHint(data.suggestion || null);
            if (data.mode !== 'on') return;
            timer = setTimeout(watch, 50);
          } catch {
            if (!signal.aborted && visible()) { report('connection'); timer = setTimeout(watch, 3000); }
          }
        }
        watch();
        doc.addEventListener('visibilitychange', watch);
        return () => { stop(); doc.removeEventListener('visibilitychange', watch); };
      }, [running, on, action]);
      useLayoutEffect(() => {
        if (!hint || !on || running || !empty) return;
        // Bind Tab to the current empty draft, including after typing and clearing.
        const draftRev = input.draftRev;
        function accept() {
          const inserted = inputActions.insertText(hint, {start:0,end:0,draftRev});
          report(inserted ? null : 'error');
        }
        const item = {text:hint, label:t('accept'), accept, dismiss:() => send('dismiss', state.hintId)};
        return slots.inject(placeholder, () => slots.register({name:placeholder, select:o => o.sessionId === sessionId ? item : null}, Hint));
      }, [hint, state.hintId, on, running, empty, input.draftRev]);
      function metric(name, m) {
        if (!m) return `${t(name)} —`;
        const ratio = m.percent === 0 && m.read > 0 ? '<0.1' : m.percent;
        const value = m.base ? `${ratio}% (${m.read}/${m.base})` : `${m.read} tok`;
        return `${t(name)} ${t(m.read > 0 ? 'hit' : 'zero')} ${value}`;
      }
      const timing = sample?.timing;
      const speed = timing && [
        `${t('dispatch')} ${timing.dispatchMs} ms`,
        timing.firstTextMs != null && `${t('first')} ${timing.firstTextMs} ms`,
        timing.requestMs != null && `${t('duration')} ${timing.requestMs} ms`,
      ].filter(Boolean).join(' · ');
      const phase = running && on ? 'reply' : state.phase;
      const details = [t('title')+' · '+t(mode), error && t(error), alert && t(alert), reason && t(reason), phase && t(phase),
        sample && metric('prediction',prediction), sample && !sample.pending && metric('follow',follow),
        prediction?.total != null && `${t('fresh')} ${prediction.total-prediction.read} · ${t('output')} ${prediction.out}`,
        speed,
        previous && sample?.pending && `${t('previous')}: ${metric('prediction',previous.prediction)} · ${metric('follow',previous.follow)}`,
        on ? t('help') : t('hint'), t('guard')].filter(Boolean).join('\n');
      const issue = error;
      return h(Fragment,null,h('style',null,css),
        h('button',{type:'button',ref:anchor,className:'lcp-toggle',role:'switch','aria-checked':on,'aria-label':t('title'),
          'aria-description':details,'data-warning':!!alert, disabled:action==='on'||action==='off'||action==='status',
          onClick:()=>send(error==='mismatch'?'status':on?'off':'on')},
          h('span',null,t('label')),h('span',{className:'lcp-track','aria-hidden':true}),
          alert && h('svg',{width:14,height:14,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeWidth:1.5,strokeLinecap:'round','aria-hidden':true},h('circle',{cx:8,cy:8,r:6.5}),h('path',{d:'M8 4.5v4M8 11v.3'})),
          issue && h('span',{className:'lcp-issue',role:'status'},t(issue))));
    }
    return {inject:['slots','locale'],apply(ctx) {
      ctx.effect(() => ctx.locale.register(ns, strings));
      ctx.slots.inject(right, () => ctx.slots.register({name:right,id:ns,order:90,locale:ns}, props => h(Control,{...props,slots:ctx.slots,key:props.sessionId})));
    }};
  },
});
