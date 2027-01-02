import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{$ as t,A as n,B as r,C as i,D as a,E as o,F as s,G as c,H as l,I as u,K as d,Mt as f,O as p,P as m,Q as h,R as g,S as ee,T as te,U as ne,V as _,W as v,X as re,Y as y,Z as ie,_ as ae,a as b,b as oe,c as se,d as ce,et as le,f as ue,g as de,h as fe,i as pe,j as me,k as he,l as x,m as ge,n as _e,o as S,p as C,q as w,r as ve,s as T,u as E,v as ye,w as be,x as xe,y as Se,z as Ce}from"./iframe-Cy0wMXh4.js";import{a as we,c as Te,d as Ee,f as De,i as Oe,l as ke,m as Ae,n as je,o as Me,p as Ne,r as Pe,s as Fe,u as Ie}from"./Viewer-B_22PdQ3.js";import{t as D}from"./jsx-runtime-DclU3Yl9.js";import{_ as Le,a as Re,c as ze,d as Be,f as Ve,g as He,h as Ue,i as We,l as Ge,m as Ke,n as qe,o as Je,p as Ye,r as Xe,s as Ze,t as Qe,u as $e}from"./Queue-Dk37wmb6.js";import{_ as et,a as tt,c as nt,d as rt,f as it,g as at,h as ot,i as st,l as ct,m as O,n as lt,o as ut,p as dt,r as ft,s as pt,t as mt,u as ht,v as gt,y as _t}from"./Settings-Dh-A5wlW.js";function vt(e){let[t,...n]=e.split(`:`),r=n.join(`:`);if(t===`item`)return{page:{kind:`item`},slug:r,docket:null};if(t===`docket`)return{page:{kind:`home`},slug:null,docket:r||null};if(t===`source`){let[e,...t]=n;return{page:{kind:`source`,docket:e,name:t.join(`:`)||null},slug:null,docket:e}}return t===`workspace`?{page:{kind:`workspace`,name:n[n.length-1]},slug:null,docket:null}:e===`settings`?{page:{kind:`settings`},slug:null,docket:null}:e===`new-docket`?{page:{kind:`new-docket`},slug:null,docket:null}:{page:{kind:`home`},slug:null,docket:null}}function yt(e,t=null){return e.kind===`settings`?Et:e.kind===`new-docket`?Dt:e.kind===`source`?`source:${e.docket}:${e.name??``}`:e.kind===`workspace`?`workspace:${e.name}`:Tt(t??``)}function bt(e,t,n){let{page:r,slug:i,docket:a}=vt(e);return i===null?r.kind===`settings`?`Settings`:r.kind===`new-docket`?`New docket`:r.kind===`source`?r.name?`Source · ${r.name}`:`New source`:r.kind===`workspace`?`Workspace · ${r.name}`:a===n?`No docket`:a??`All dockets`:t.find(e=>e.slug===i)?.title??i}function xt(e,t){return e.includes(t)?e:[...e,t]}function St(e,t){let n=e.indexOf(t),r=e.filter(e=>e!==t);return{open:r,next:r[Math.min(Math.max(n,0),r.length-1)]??``}}function Ct(e){let t=e.tags.url??``,n=``;try{n=t?new URL(t).hostname:``}catch{n=``}return`${/(^|\.)github\.com$/.test(n)?`GH`:/(^|\.)gitlab\.com$/.test(n)?`GL`:/(^|\.)linear\.app$/.test(n)?`LIN`:/atlassian\.net$/.test(n)?`JIRA`:e.source.slice(0,2).toUpperCase()}:${e.id.match(/#\d+$/)?.[0]??e.id}`}var wt,Tt,Et,Dt;function Ot(){return(Ot=e((()=>{wt=e=>`item:${e}`,Tt=e=>`docket:${e}`,Et=`settings`,Dt=`new-docket`})))()}function kt(e,t){let n=e===``?[]:e.split(`
`),r=t.split(`
`),i=0;for(;i<n.length&&i<r.length&&n[i]===r[i];)i++;let a=n.length,o=r.length;for(;a>i&&o>i&&n[a-1]===r[o-1];)a--,o--;let s=new Set,c=a-i,l=o-i;if(l===0)return s;if(c===0||c*l>At){for(let e=i;e<o;e++)s.add(e);return s}let u=Array.from({length:c+1},()=>new Uint32Array(l+1));for(let e=c-1;e>=0;e--)for(let t=l-1;t>=0;t--)u[e][t]=n[i+e]===r[i+t]?u[e+1][t+1]+1:Math.max(u[e+1][t],u[e][t+1]);let d=0,f=0;for(;f<l;)d<c&&n[i+d]===r[i+f]?(d++,f++):d<c&&u[d+1][f]>=u[d][f+1]?d++:(s.add(i+f),f++);return s}var At;function jt(){return(jt=e((()=>{At=4e6})))()}function Mt(e){let{slug:t,flow:r}=e,i=r.brief??``,a=(0,k.useRef)(null),[o,s]=(0,k.useState)(null),[c,l]=(0,k.useState)(!1),[u,d]=(0,k.useState)(null),f=(0,k.useMemo)(()=>Ee(i),[i]),p=(0,k.useMemo)(()=>r.briefSubmitted===null?new Set:kt(r.briefSubmitted,i),[r.briefSubmitted,i]);(0,k.useLayoutEffect)(()=>{if(a.current)for(let e of Array.from(a.current.querySelectorAll(`[data-line]`))){let t=Number(e.dataset.line),n=Number(e.dataset.lineEnd),r=!1;for(let e=t;e<n;e++)p.has(e)&&(r=!0);e.classList.toggle(`changed`,r)}},[f,p,o===null]);let m=async t=>{l(!0),d(null);try{await t(),s(null),e.onChanged()}catch(e){d(String(e))}finally{l(!1)}},h=()=>o===null?Promise.resolve():m(()=>w.saveBrief(t,o)),g=()=>m(()=>w.submitBrief(t,o??i).then(()=>e.onSubmitted?.())),ee=n(r,`brief`),te=ye(r),ne=o===null?ae(r)||!te:o!==r.briefSubmitted,_=ee?`Claude planned from this brief. It's read-only now: Start over to change it.`:te?ae(r)?`Changed since you submitted it.`:`Submitted to Claude.`:`Not submitted: Claude starts planning when you submit the brief.`,v=o===null?null:{path:`brief.md`,label:`brief.md`,content:o,saved:i,readOnly:!1,diskChanged:null,problem:null};return(0,A.jsxs)(`div`,{className:`doc-pane brief-pane`,children:[(0,A.jsxs)(`div`,{className:`doc-tools`,children:[(0,A.jsx)(`span`,{className:`muted`,children:_}),u&&(0,A.jsx)(`span`,{className:`error`,children:u}),ee?null:o===null?(0,A.jsx)(`button`,{onClick:()=>s(i),title:`Edit the brief's Markdown; saving makes a new version`,children:`Edit`}):(0,A.jsxs)(A.Fragment,{children:[(0,A.jsx)(`button`,{onClick:h,disabled:c||o===i,children:`Save`}),(0,A.jsx)(`button`,{onClick:()=>s(null),disabled:c,children:`Cancel`})]}),!ee&&(0,A.jsx)(`button`,{className:`primary`,onClick:g,disabled:c||!ne||!(o??i).trim(),title:te?`Send Claude what changed in the brief since you last submitted it`:`Start the item's Claude session with this brief: it plans the work in plan mode for you to approve`,children:c?`Submitting…`:`Submit brief`})]}),v?(0,A.jsx)(Oe,{tab:v,onEdit:s,onSave:h,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):(0,A.jsx)(`div`,{className:`doc`,ref:a,dangerouslySetInnerHTML:{__html:f},onClick:e=>{let t=e.target.closest(`a`);if(!t)return;e.preventDefault();let n=t.getAttribute(`href`);n&&/^(https?:|mailto:)/i.test(n)&&Ne(n)}})]})}var k,A;function Nt(){return(Nt=e((()=>{De(),k=f(),Ie(),jt(),xe(),y(),we(),A=D(),Mt.__docgenInfo={description:``,methods:[],displayName:`BriefPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was saved or submitted: read the flow again.`},onSubmitted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was submitted: Claude plans next.`}}}})))()}function Pt(e){for(let t of Array.from(e.querySelectorAll(Lt))){let e=t.parentNode;for(;t.firstChild;)e.insertBefore(t.firstChild,t);e.removeChild(t),e.normalize()}}function Ft(e){let t=[],n=``,r=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);for(let e=r.nextNode();e;e=r.nextNode()){let r=e,i=[],a=r.data;for(let e=0;e<a.length;e++)/\s/.test(a[e])||(i.push(e),n+=a[e]);t.push({node:r,chars:i})}return{nodes:t,flat:n}}function j(e,t,n,r){let i=r.replace(/\s+/g,``);for(let t of Array.from(e.querySelectorAll(`h1,h2,h3,h4,h5,h6`))){if((t.textContent??``).replace(/\s+/g,``)!==i)continue;let e=0;for(let{node:r,chars:i}of n){if(t.contains(r))return e;e+=i.length}}return t.indexOf(i)}function It(e,t){Pt(e);let n=new Set;for(let r of t){let{nodes:t,flat:i}=Ft(e),a=r.quote.replace(/\s+/g,``);if(!a){n.add(r.id);continue}let o=r.heading?Math.max(0,j(e,i,t,r.heading)):0,s=i.indexOf(a,o);if(s<0&&(s=i.indexOf(a)),s<0){n.add(r.id);continue}let c=s+a.length,l=[],u=0;for(let{node:e,chars:n}of t){let t=Math.max(s,u),r=Math.min(c,u+n.length);t<r&&l.push({node:e,start:n[t-u],stop:n[r-u-1]+1}),u+=n.length}for(let{node:e,start:t,stop:n}of l.reverse()){let i=document.createRange();i.setStart(e,t),i.setEnd(e,n);let a=document.createElement(`mark`);a.className=`anchor`,a.dataset.thread=r.id,i.surroundContents(a)}}return n}var Lt;function Rt(){return(Rt=e((()=>{Lt=`mark.anchor`})))()}function zt(e){let{slug:t,threads:n}=e,[r,i]=(0,M.useState)(null),a=async e=>{try{return i(null),await e(),!0}catch(e){return i(String(e)),!1}},o=n.filter(e=>!e.resolved),s=n.filter(e=>e.resolved),c=e=>e.messages[e.messages.length-1],l=o.filter(e=>c(e)?.author===`you`&&c(e)?.state!==`queued`),u=l.some(e=>c(e)?.state===`submitted`),d=`item's session`;return(0,N.jsxs)(`aside`,{className:`threads`,"aria-label":`Comments`,children:[e.queued>0&&!e.readOnly&&(0,N.jsxs)(`div`,{className:`submit-bar`,children:[(0,N.jsxs)(`span`,{children:[e.queued,` unsent `,e.queued===1?`comment`:`comments`]}),(0,N.jsx)(`span`,{className:`muted`,children:e.sentBy})]}),l.length>0&&(0,N.jsxs)(`div`,{className:`awaiting`,role:`status`,children:[(0,N.jsx)(`span`,{className:`dot busy pulse`}),(0,N.jsx)(`span`,{children:u?`Sending ${l.length===1?`your comment`:`${l.length} comments`} to the ${d}…`:`The ${d} has ${l.length===1?`your comment`:`${l.length} comments`}; waiting for ${l.length===1?`its reply`:`replies`}.`})]}),r&&(0,N.jsx)(`div`,{className:`error`,children:r}),e.draft&&(0,N.jsx)(Vt,{quote:e.draft.quote,placeholder:`Comment on this passage…`,onCancel:e.onDraftDone,onSend:async n=>{await a(()=>w.addComment(t,{doc:e.doc??`doc.md`,quote:e.draft.quote,heading:e.draft.heading,body:n}))&&e.onDraftDone()}}),!n.length&&!e.draft&&(0,N.jsx)(`p`,{className:`muted threads-empty`,children:e.readOnly?`No comments.`:`Select text in the doc to comment on it.`}),[...o,...s].map(n=>(0,N.jsx)(Bt,{thread:n,missing:e.missing.has(n.id),active:e.active===n.id,onActive:()=>e.onActive(n.id),onDeactivate:()=>e.active===n.id&&e.onActive(null),run:a,slug:t,readOnly:e.readOnly},n.id))]})}function Bt(e){let{thread:t,slug:n,run:r}=e,[i,a]=(0,M.useState)(!1),[o,s]=(0,M.useState)(!t.resolved),{onDeactivate:c}=e;(0,M.useEffect)(()=>{s(!t.resolved),t.resolved&&c()},[t.resolved]);let l=(0,M.useRef)(null);(0,M.useEffect)(()=>{e.active&&l.current?.scrollIntoView?.({block:`nearest`})},[e.active]);let u=t.messages[t.messages.length-1],d=t.kind===`question`?`Accept pick`:u?.author===`claude`?`Accept`:`Resolve`;return t.resolved&&!o?(0,N.jsx)(`div`,{className:`thread resolved`,ref:l,children:(0,N.jsxs)(`button`,{className:`link`,title:`Show the thread and its passage`,onClick:()=>{s(!0),e.onActive()},children:[`✓ Resolved: “`,t.quote.slice(0,60),t.quote.length>60?`…`:``,`”`]})}):(0,N.jsxs)(`div`,{className:`thread ${e.active?`active`:``} ${t.kind}`,ref:l,onClick:e.onActive,"data-thread":t.id,children:[(0,N.jsxs)(`div`,{className:`thread-quote`,children:[t.kind===`question`&&(0,N.jsx)(`span`,{className:`badge warn`,children:`Question`}),e.missing&&(0,N.jsx)(`span`,{className:`badge`,title:`The text this thread was on has been rewritten`,children:`text changed`}),(0,N.jsx)(`blockquote`,{children:t.quote})]}),t.pick&&(0,N.jsxs)(`div`,{className:`pick`,children:[(0,N.jsx)(`strong`,{children:`Claude would pick:`}),` `,t.pick]}),t.messages.map(e=>(0,N.jsxs)(`div`,{className:`msg ${e.author} ${e.state}`,children:[(0,N.jsx)(`span`,{className:`who`,children:e.author===`you`?`You`:`Claude`}),(0,N.jsx)(`span`,{className:`body`,children:e.body}),e.state===`queued`&&(0,N.jsxs)(`span`,{className:`draft-tag`,children:[`unsent`,(0,N.jsx)(`button`,{className:`link`,onClick:()=>r(()=>w.discardComment(n,e.id)),"aria-label":`Discard`,children:`×`})]}),e.state===`submitted`&&(0,N.jsx)(`span`,{className:`draft-tag`,children:`sending…`}),e.state===`delivered`&&e.author===`you`&&e===u&&!t.resolved&&(0,N.jsx)(`span`,{className:`draft-tag`,children:`delivered · waiting for Claude`})]},e.id)),t.readonly||e.readOnly?(0,N.jsx)(`p`,{className:`muted small`,children:e.readOnly?`Read-only.`:`Read-only: this thread was on the plan when it locked.`}):i?(0,N.jsx)(Vt,{placeholder:t.resolved?`Reply to reopen…`:`Reply…`,onCancel:()=>a(!1),onSend:async e=>{await r(()=>w.replyComment(n,t.id,e))&&a(!1)}}):(0,N.jsxs)(`div`,{className:`thread-actions`,children:[ie(t)&&(0,N.jsx)(`button`,{onClick:()=>r(()=>w.resolveThread(n,t.id)),title:t.kind===`question`?`Go with Claude's pick`:`Close this thread`,children:d}),(0,N.jsx)(`button`,{onClick:()=>a(!0),children:t.resolved?`Reopen`:`Reply`}),t.resolved&&(0,N.jsx)(`button`,{className:`link`,onClick:e=>{e.stopPropagation(),s(!1),c()},children:`Collapse`})]})]})}function Vt(e){let[t,n]=(0,M.useState)(``);return(0,N.jsxs)(`div`,{className:`composer`,onClick:e=>e.stopPropagation(),children:[e.quote&&(0,N.jsx)(`blockquote`,{children:e.quote}),(0,N.jsx)(`textarea`,{autoFocus:!0,value:t,placeholder:e.placeholder,onChange:e=>n(e.target.value),onKeyDown:n=>{n.key===`Enter`&&(n.metaKey||n.ctrlKey)&&t.trim()&&e.onSend(t.trim()),n.key===`Escape`&&e.onCancel()}}),(0,N.jsxs)(`div`,{className:`composer-actions`,children:[(0,N.jsx)(`span`,{className:`muted small`,children:`Queued until you submit`}),(0,N.jsx)(`button`,{onClick:e.onCancel,children:`Cancel`}),(0,N.jsx)(`button`,{className:`primary`,disabled:!t.trim(),onClick:()=>e.onSend(t.trim()),children:`Add`})]})]})}var M,N;function Ht(){return(Ht=e((()=>{M=f(),y(),N=D(),zt.__docgenInfo={description:`A doc's comment threads (the item doc's or the plan's), beside it. Your comments and replies queue, and the step's
decision button sends them (No, keep planning or No, keep building: one way to send), so there's no Submit here.
Claude always replies; only you resolve, and accepting Claude's answer or pick is the same, and tells the session.`,methods:[],displayName:`Threads`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`The doc new threads go on.`},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:``},missing:{required:!0,tsType:{name:`Set`,elements:[{name:`string`}],raw:`Set<string>`},description:`Threads whose quoted text is no longer in the doc.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:`What sends your unsent messages, e.g. "No, keep building sends them".`},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc's threads can't take replies any more (a step you've passed).`},draft:{required:!0,tsType:{name:`union`,raw:`Draft | null`,elements:[{name:`Draft`},{name:`null`}]},description:``},onDraftDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},active:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onActive:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(id: string | null) => void`,signature:{arguments:[{type:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},name:`id`}],return:{name:`void`}}},description:``}}}})))()}function Ut(e){let{slug:t,text:n}=e,r=e.doc??`doc.md`,i=(0,P.useRef)(null),[a,o]=(0,P.useState)(null),[s,c]=(0,P.useState)(null),l=(0,P.useMemo)(()=>Ee(n??``),[n]),[u,d]=(0,P.useState)(e.seen),f=(0,P.useMemo)(()=>u===null||n===null?new Set:kt(u,n),[u,n]),p=e.authors.includes(`you`)&&e.authors.includes(`claude`),[m,h]=(0,P.useState)(null),[g,ee]=(0,P.useState)(null),[te,ne]=(0,P.useState)(new Set),_=e.threads.filter(e=>!e.resolved||e.id===g),v=JSON.stringify(_.map(e=>[e.id,e.quote,e.heading]));(0,P.useLayoutEffect)(()=>{if(!i.current)return;Wt(i.current,f,p?e.authors:[]);let t=It(i.current,_);for(let e of Array.from(i.current.querySelectorAll(`mark.anchor`)))e.classList.toggle(`active`,e.dataset.thread===g);ne(e=>[...e].sort().join()===[...t].sort().join()?e:t)},[l,v,g,a===null,f,p,e.authors.join()]),(0,P.useEffect)(()=>{n!==null&&w.markSeen(t,r).catch(()=>{})},[t,r,n]),(0,P.useEffect)(()=>()=>void w.markSeen(t,r).catch(()=>{}),[t,r]);let re=async()=>{if(a!==null)try{await w.saveDoc(t,a,r),o(null),c(null)}catch(e){c(String(e))}},y=a===null?null:{path:r,label:r,content:a,saved:n??``,readOnly:!1,diskChanged:null,problem:null};return(0,F.jsxs)(`div`,{className:`doc-pane with-threads`,children:[(0,F.jsxs)(`div`,{className:`doc-main ${e.after?`scrolls`:``}`,children:[(0,F.jsxs)(`div`,{className:`doc-tools`,children:[f.size>0&&a===null&&(0,F.jsx)(`button`,{onClick:()=>d(n),title:`Clear the highlights on what changed since you last looked`,children:`Mark read`}),s&&(0,F.jsx)(`span`,{className:`error`,children:s}),e.readOnly&&(0,F.jsx)(`span`,{className:`muted`,children:e.readOnly}),a===null&&!e.readOnly&&(0,F.jsx)(`button`,{onClick:()=>o(n??``),title:`Edit the doc's Markdown; saving makes a new version`,children:n===null?`Write it`:`Edit`}),a!==null&&(0,F.jsxs)(F.Fragment,{children:[(0,F.jsx)(`button`,{className:`primary`,onClick:re,disabled:a===(n??``),children:`Save`}),(0,F.jsx)(`button`,{onClick:()=>o(null),children:`Cancel`})]})]}),y?(0,F.jsx)(Oe,{tab:y,onEdit:o,onSave:re,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):n===null?(0,F.jsx)(`div`,{className:`doc-empty muted`,children:e.empty}):(0,F.jsx)(`div`,{className:`doc`,ref:i,dangerouslySetInnerHTML:{__html:l},onClick:e=>{let t=e.target.closest(`mark.anchor`);t?.dataset.thread&&ee(t.dataset.thread);let n=e.target.closest(`a`);if(n){e.preventDefault();let t=n.getAttribute(`href`);t&&/^(https?:|mailto:)/i.test(t)&&Ne(t)}},onMouseUp:()=>{if(e.readOnly)return;let t=i.current&&ke(i.current,r);t&&h({quote:t.text,heading:t.heading??null})}}),a===null&&e.after]}),n!==null&&(0,F.jsx)(zt,{slug:t,doc:r,threads:e.threads,missing:te,queued:e.queued,sentBy:e.sentBy,readOnly:e.readOnly,draft:m,onDraftDone:()=>{h(null),window.getSelection()?.removeAllRanges()},active:g,onActive:ee})]})}function Wt(e,t,n){for(let r of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(r.dataset.line),i=Number(r.dataset.lineEnd),a=Array.from(r.querySelectorAll(`[data-line]`)).map(e=>[Number(e.dataset.line),Number(e.dataset.lineEnd)]),o=!1,s=!1;for(let r=e;r<i;r++)a.some(([e,t])=>r>=e&&r<t)||(t.has(r)&&(o=!0),n[r]===`claude`&&(s=!0));r.classList.toggle(`changed`,o),r.classList.toggle(`by-claude`,s)}}var P,F;function Gt(){return(Gt=e((()=>{P=f(),De(),Ie(),jt(),Te(),y(),Rt(),Ht(),we(),F=D(),Ut.__docgenInfo={description:`The item doc, or the plan (\`doc\`): rendered Markdown, with an Edit toggle (CodeMirror on the source, saved through Docket
as a version by you). Showing it marks it seen, and so does leaving it.

Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
the doc too, Claude's blocks have a bar.`,methods:[],displayName:`DocPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`Which doc: the item doc (the default) or the plan.`},after:{required:!1,tsType:{name:`ReactNode`},description:`Shown under the doc, in the same scroll (the plan's worker tasks).`},text:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},empty:{required:!0,tsType:{name:`string`},description:`Shown while there's no doc yet.`},seen:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`The text when you last looked (none: you haven't, so nothing is marked new).`},authors:{required:!0,tsType:{name:`Array`,elements:[{name:`union`,raw:`"you" | "claude"`,elements:[{name:`literal`,value:`"you"`},{name:`literal`,value:`"claude"`}]}],raw:`Author[]`},description:"Who wrote each line of `text`."},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:`The doc's threads.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:"What sends them: the step's decision button (`Threads`)."},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc can't be changed any more (a step you've passed): no editing or new comments.`}}}})))()}function Kt(e){let[t,n]=(0,Jt.useState)(!1),[r,i]=(0,Jt.useState)(!1),[a,o]=(0,Jt.useState)(null),s=async t=>{i(!0),o(null);try{await t.run(),n(!1),e.onDone()}catch(e){o(String(e))}finally{i(!1)}},[c]=e.choices,{keep:l}=e;return(0,I.jsxs)(`div`,{className:`split-button`,children:[a&&(0,I.jsx)(`span`,{className:`error`,children:a}),(0,I.jsx)(`button`,{className:`primary split-main`,onClick:()=>s(c),disabled:r,title:c.detail,children:r?`Sending…`:c.label}),(0,I.jsx)(`button`,{className:`primary split-arrow`,onClick:()=>n(e=>!e),disabled:r,"aria-label":e.more,"aria-expanded":t,children:`▾`}),t&&(0,I.jsxs)(`div`,{className:`split-menu`,role:`menu`,children:[e.choices.map(e=>(0,I.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(e),disabled:r,children:[(0,I.jsx)(`span`,{className:`split-label`,children:e.label}),(0,I.jsx)(`span`,{className:`split-detail muted`,children:e.detail})]},e.label)),(0,I.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(l),disabled:r||!l.enabled,children:[(0,I.jsx)(`span`,{className:`split-label`,children:l.label}),(0,I.jsx)(`span`,{className:`split-detail muted`,children:l.enabled?l.detail:l.why})]})]})]})}function qt(e){return e===1?`your comment`:`your ${e} comments`}var Jt,I;function Yt(){return(Yt=e((()=>{Jt=f(),I=D(),Kt.__docgenInfo={description:``,methods:[],displayName:`DecisionButton`,props:{choices:{required:!0,tsType:{name:`Array`,elements:[{name:`Choice`}],raw:`Choice[]`},description:`The choices, the default first.`},keep:{required:!0,tsType:{name:`intersection`,raw:`Choice & { enabled: boolean; why: string }`,elements:[{name:`Choice`},{name:`signature`,type:`object`,raw:`{ enabled: boolean; why: string }`,signature:{properties:[{key:`enabled`,value:{name:`boolean`,required:!0}},{key:`why`,value:{name:`string`,required:!0}}]}}]},description:`"No, keep …": what to change goes with it. Off until there's something to send.`},more:{required:!0,tsType:{name:`string`},description:`The arrow's label, e.g. "Other ways to approve the plan".`},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`After any choice went through.`}}}})))()}function Xt(e){let{slug:t,flow:r}=e,i=n(r,`plan`),a=!i&&ye(r)&&e.status===`working`,o=fe(r)&&!a,s=te(r),c=r.mode===null?a?`Claude is planning, in plan mode.`:o?`Claude's plan is waiting for you. Comment on it to refine it, or approve it.`:ye(r)?`Claude is planning, in plan mode.`:`No plan yet: submit the brief first.`:$t[r.mode]??`You approved the plan (${r.mode}).`;return(0,Qt.jsxs)(`div`,{className:`plan-pane`,children:[(0,Qt.jsxs)(`div`,{className:`plan-bar`,children:[(0,Qt.jsxs)(`span`,{className:`muted`,children:[a&&(0,Qt.jsx)(`span`,{className:`dot busy pulse`}),` `,c]}),o&&(0,Qt.jsx)(Zt,{slug:t,queued:s,onChanged:e.onChanged,onRestarted:e.onRestarted,onApproved:e.onApproved})]}),(0,Qt.jsx)(Ut,{slug:t,doc:v,text:r.plan,readOnly:i?`Read-only: you approved it. Start over to plan again.`:void 0,empty:ye(r)?`Claude presents the plan here once it has looked into the brief: the approach, the criteria and the decisions behind them. Select text to comment on it; Claude refines the plan with you.`:`The plan shows here once you submit the brief: Claude researches it in plan mode and presents how the work will be done, for you to refine and approve.`,seen:r.planSeen,authors:r.planAuthors,threads:oe(r,v),queued:s,sentBy:o?`No, keep planning sends them`:`No, keep planning sends them once Claude stops`},t)]})}function Zt(e){let t=t=>async()=>{await w.submitPlan(e.slug,t)&&e.onRestarted?.(),e.onApproved?.()};return(0,Qt.jsx)(Kt,{choices:ne.map(e=>({label:e.label,detail:e.detail,run:t(e.approval)})),keep:{label:`No, keep planning`,detail:`Sends ${qt(e.queued)}; Claude revises the plan.`,why:`Comment on the plan first, to say what to change.`,enabled:e.queued>0,run:()=>w.keepPlanning(e.slug)},more:`Other ways to approve the plan`,onDone:e.onChanged})}var Qt,$t;function en(){return(en=e((()=>{y(),Gt(),Yt(),xe(),Qt=D(),$t={acceptEdits:`You approved the plan: Claude builds it and auto-accepts edits.`,default:`You approved the plan: Claude builds it and asks before each edit.`},Xt.__docgenInfo={description:``,methods:[],displayName:`PlanPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!1,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:`The item's session's status: while Claude works, it's revising the plan.`},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}},Zt.__docgenInfo={description:`Approve: the main button is Claude's first choice, named; the arrow shows the others.`,methods:[],displayName:`ApproveButton`,props:{slug:{required:!0,tsType:{name:`string`},description:``},queued:{required:!0,tsType:{name:`number`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function tn(e){let{slug:t,flow:n,status:r}=e,i=n.mode!==null&&r===`working`,a=n.mode!==null&&r===`blocked`,o=i&&!n.accepted,s=de(n,r),c=s||n.accepted&&n.mode!==null&&n.doc!==null&&!ge(r),u=te(n),d=[u>0&&qt(u),n.docEdited&&`your edits to the doc`].filter(Boolean).join(` and `),f=a?n.accepted?`Claude is publishing the work, and waits on a dialog in its session: answer it in the Claude panel.`:`Claude is building the plan, and waits on a dialog in its session: answer it in the Claude panel. Review what it built once it stops.`:o?`Claude is building the plan. This doc says what it built, and why, as it goes.`:n.accepted?i?`You accepted the work. Claude is publishing it: by default, opening or updating its pull request.`:`You accepted the work as this doc says it is. Docket can't tell whether Claude published it: check the chat, and press Publish to have Claude try.`:s?`Claude has stopped: review what it built. Comment on the doc or edit it to say how the work should be, or accept it.`:n.mode===null?null:`Claude builds the plan here once it starts.`;return(0,nn.jsxs)(`div`,{className:`plan-pane`,children:[f&&(0,nn.jsxs)(`div`,{className:`plan-bar`,children:[(0,nn.jsxs)(`span`,{className:`muted`,children:[i&&(0,nn.jsx)(`span`,{className:`dot busy pulse`}),` `,f]}),c&&(0,nn.jsx)(Kt,{choices:[{label:n.accepted?`Publish`:`Accept`,detail:n.accepted?`Have Claude publish the work: push it, and open its pull request or update the one already open.`:`Accept the work as this doc says it is, and have Claude publish it: push it, and open or update its pull request.`,run:()=>w.acceptWork(t)}],keep:{label:`No, keep building`,detail:`Sends ${d}; Claude changes the code to match the doc.`,why:`Comment on the doc or edit it first, to say what to change.`,enabled:u>0||n.docEdited,run:()=>w.keepBuilding(t)},more:`Other ways to finish the review`,onDone:e.onChanged})]}),(0,nn.jsx)(Ut,{slug:t,text:n.doc,empty:ye(n)?`Review: what Claude built, the decisions behind it and the evidence for each criterion, as it works.`:`Review: what Claude built and why, shared by you and Claude. Submit the brief to start, or write it yourself.`,seen:n.seen,authors:n.authors,threads:oe(n,l),queued:u,sentBy:c?`No, keep building sends them`:`No, keep building sends them once Claude stops`},t)]})}var nn;function rn(){return(rn=e((()=>{y(),Gt(),Yt(),xe(),nn=D(),tn.__docgenInfo={description:``,methods:[],displayName:`ReviewPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!0,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function an(e,t=Date.now()/1e3){let n=Math.max(0,t-e);return n<60?`just now`:n<3600?`${Math.floor(n/60)}m ago`:n<86400?`${Math.floor(n/3600)}h ago`:new Date(e*1e3).toLocaleDateString()}function on(e){let{slug:t}=e,n=e.doc??`doc.md`,[r,i]=(0,L.useState)(null),[a,o]=(0,L.useState)(null),[s,c]=(0,L.useState)(null),[l,u]=(0,L.useState)(null);(0,L.useEffect)(()=>{let e=!0;return w.docHistory(t,n).then(t=>e&&i(t)).catch(t=>e&&u(String(t))),()=>{e=!1}},[t,n,e.current]),(0,L.useEffect)(()=>{if(!a)return c(null);let e=!0;return w.docVersion(t,a,n).then(t=>e&&c(t)).catch(t=>e&&u(String(t))),()=>{e=!1}},[t,n,a]);let d=(0,L.useMemo)(()=>Ee(s??``),[s]),f=(0,L.useMemo)(()=>s===null||e.current===null?new Set:kt(e.current,s),[s,e.current]),p=r?.[0]?.id,h=async r=>{if(await m(`Restore the version from ${an(r.at)} ("${r.summary}")? It becomes the doc's newest version; nothing is lost.`,`Restore`))try{await w.restoreDoc(t,r.id,n),e.onRestored()}catch(e){u(String(e))}},g=r?.find(e=>e.id===a);return(0,R.jsxs)(`div`,{className:`doc-pane history`,children:[(0,R.jsxs)(`aside`,{className:`versions`,"aria-label":`Versions`,children:[l&&(0,R.jsx)(`div`,{className:`error`,children:l}),r===null?(0,R.jsx)(`p`,{className:`muted`,children:`Loading…`}):r.length===0?(0,R.jsx)(`p`,{className:`muted`,children:`No versions yet. Every change, by you or Claude, becomes one.`}):(0,R.jsx)(`ol`,{children:r.map(e=>(0,R.jsx)(`li`,{children:(0,R.jsxs)(`button`,{className:`version ${a===e.id?`on`:``}`,"aria-current":a===e.id?`true`:void 0,onClick:()=>o(e.id),children:[(0,R.jsx)(`span`,{className:`who ${e.author}`,children:e.author===`you`?`You`:`Claude`}),(0,R.jsx)(`span`,{className:`summary`,children:e.summary}),(0,R.jsxs)(`span`,{className:`muted small`,children:[an(e.at),e.id===p&&` · current`]})]})},e.id))})]}),(0,R.jsxs)(`div`,{className:`doc-main`,children:[g&&(0,R.jsxs)(`div`,{className:`doc-tools`,children:[(0,R.jsx)(`span`,{className:`muted`,children:g.id===p?`The current version.`:`Highlighted: what differs from the current doc.`}),g.id!==p&&(0,R.jsx)(`button`,{className:`primary`,onClick:()=>h(g),children:`Restore this version`})]}),s===null?(0,R.jsx)(`div`,{className:`doc-empty muted`,children:`Pick a version to see it.`}):(0,R.jsx)(`div`,{className:`doc`,ref:e=>{if(e)for(let t of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(t.dataset.line),n=Number(t.dataset.lineEnd),r=!1;for(let t=e;t<n;t++)f.has(t)&&(r=!0);t.classList.toggle(`changed`,r)}},dangerouslySetInnerHTML:{__html:d}})]})]})}var L,R;function sn(){return(sn=e((()=>{L=f(),y(),Ie(),jt(),s(),R=D(),on.__docgenInfo={description:`One doc's history: every version of the item doc, the plan or the brief, newest first, with who
made it. Picking one shows it, with what differs from the current text highlighted. Restoring it
adds it as a new version; nothing in the history is ever lost.`,methods:[],displayName:`History`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof BRIEF_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`BRIEF_DOC`},{name:`PLAN_DOC`}]},description:`Which doc (default the item doc).`},current:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`Its current text, to compare with (and to reload the list when it changes).`},onRestored:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function cn(e){let{item:t,flow:n}=e,[r,s]=(0,fn.useState)(!1),[c,u]=(0,fn.useState)(null),[d,f]=(0,fn.useState)(!1),m=o(n,e.view),h=Se(n),g=p(e.states,t),te=dn(n?n.doc:void 0)&&g===`working`,ne=dn(n?n.plan:void 0)&&g===`working`,_=async()=>{if(n?.brief){s(!0),u(null);try{await w.submitBrief(t.slug,n.brief),e.onChanged(),re(`plan`)}catch(e){u(String(e))}finally{s(!1)}}},re=t=>{f(!1),e.onView(t)},y=$e(e.states,t)[0],ie=Ge(e.states,t),ae=Re(t,n&&be(n),e.states);return(0,z.jsxs)(`div`,{className:`item-tab`,children:[(0,z.jsxs)(`header`,{className:`item-head`,children:[(0,z.jsx)(`span`,{className:`item-title`,title:t.title,children:t.title}),n&&(0,z.jsxs)(`span`,{className:`item-status ${ae??`none`}`,title:`What the item needs from you, from its docs and its sessions`,children:[ae&&(0,z.jsx)(`span`,{className:`dot ${Je(ae)}`}),ae?We[ae]:`Not started`]}),y&&(y.task||y.msg||y.kind)&&(0,z.jsxs)(`span`,{className:`item-reason`,title:`${Ue(y)}: ${Ye(y)}`,children:[y.task&&(0,z.jsxs)(`b`,{children:[y.task,`: `]}),Ye(y)]}),ie&&!Ke(e.shown,ie)&&(0,z.jsx)(`button`,{className:`item-chat primary`,onClick:()=>e.onShow(ie,{answer:!0}),title:ie.kind===`task`?`The ${ie.task} session is waiting on a dialog: show it in the Claude panel, to type into`:`The item's session is waiting on a dialog: show it in the Claude panel`,children:`Answer`})]}),(0,z.jsxs)(`nav`,{className:`tracker`,"aria-label":`Item progress`,children:[t.tags.url?(0,z.jsx)(`button`,{className:`link item-source`,onClick:()=>Ne(t.tags.url),title:`Open ${t.id} where it came from: ${t.tags.url}`,children:Ct(t)}):(0,z.jsx)(`span`,{className:`item-source muted`,title:t.id,children:Ct(t)}),(0,z.jsx)(`ol`,{children:C.map((e,t)=>{let r=n?me(n,e,g):{text:``,done:!1,busy:!1},a=he(n,e),o=e===`plan`?v:l,s=n&&!a&&e!==`brief`;return(0,z.jsxs)(`li`,{className:`track-step ${r.done?`done`:``} ${h===e?`current`:``} ${a?`locked`:``}`,children:[t>0&&(0,z.jsx)(`span`,{className:`track-line`,"aria-hidden":!0}),(0,z.jsxs)(`button`,{"aria-current":m===e?`page`:void 0,className:m===e?`on`:``,onClick:()=>re(e),disabled:a,title:a?`Review opens once you approve the plan, and Claude builds it`:void 0,children:[(0,z.jsx)(`span`,{className:`track-dot`,"aria-hidden":!0,children:r.done?`✓`:t+1}),(0,z.jsxs)(`span`,{className:`track-text`,children:[(0,z.jsxs)(`span`,{className:`track-label`,children:[ue[e],(r.busy||s&&(e===`plan`?ne:te))&&(0,z.jsx)(`span`,{className:`dot busy pulse`,"aria-label":`Claude is at work`}),s&&!!i(n,o)&&(0,z.jsxs)(`span`,{className:`count`,title:`Open threads`,children:[`💬`,i(n,o)]}),s&&!!ee(n,o)&&(0,z.jsxs)(`span`,{className:`count question`,title:`Questions from Claude`,children:[`?`,ee(n,o)]})]}),(0,z.jsx)(`span`,{className:`track-state`,children:r.text})]})]})]},e)})}),(0,z.jsxs)(`span`,{className:`step-action`,children:[n&&a(n)===`brief`&&n.briefSubmitted===null&&m!==`brief`&&(0,z.jsx)(`button`,{className:`primary`,onClick:_,disabled:r||!n.brief?.trim(),title:`Start the item's Claude session with the brief: it plans the work in plan mode for you to approve.`,children:r?`Submitting…`:`Submit brief`}),(0,z.jsx)(`button`,{"aria-pressed":d,className:d?`on`:``,onClick:()=>f(e=>!e),title:`Every version of the ${ue[m].toLowerCase()}, by you or Claude`,children:`History`})]})]}),c&&(0,z.jsx)(`div`,{className:`error item-error`,children:c}),(0,z.jsx)(`div`,{className:`step-body`,children:n&&(d?(0,z.jsx)(un,{step:m,slug:t.slug,flow:n,onChanged:e.onChanged,onDone:()=>f(!1)}):(0,z.jsx)(ln,{step:m,item:t,flow:n,status:g,onChanged:e.onChanged,onRestarted:e.onRestarted,onAdvance:re}))})]})}function ln(e){let{step:t,item:n,flow:r,status:i,onChanged:a}=e;return t===`brief`?(0,z.jsx)(Mt,{slug:n.slug,flow:r,onChanged:a,onSubmitted:()=>e.onAdvance(`plan`)},n.slug):t===`plan`?(0,z.jsx)(Xt,{slug:n.slug,flow:r,status:i,onChanged:a,onRestarted:e.onRestarted,onApproved:()=>e.onAdvance(`review`)},n.slug):(0,z.jsx)(tn,{slug:n.slug,flow:r,status:i,onChanged:a},n.slug)}function un({step:e,slug:t,flow:n,onChanged:r,onDone:i}){let a=()=>{r(),i()};return e===`brief`?(0,z.jsx)(on,{slug:t,doc:_,current:n.brief,onRestored:a},`${t}-brief`):e===`plan`?(0,z.jsx)(on,{slug:t,doc:v,current:n.plan,onRestored:a},`${t}-plan`):(0,z.jsx)(on,{slug:t,doc:l,current:n.doc,onRestored:a},`${t}-doc`)}function dn(e){let t=(0,fn.useRef)(null),[,n]=(0,fn.useState)(0),r=Date.now();!t.current||t.current.text===void 0?t.current={text:e,at:0}:t.current.text!==e&&(t.current={text:e,at:r});let i=r-t.current.at<pn;return(0,fn.useEffect)(()=>{if(!i)return;let e=window.setTimeout(()=>n(e=>e+1),pn);return()=>clearTimeout(e)}),i}var fn,z,pn;function mn(){return(mn=e((()=>{fn=f(),De(),Ot(),y(),Nt(),en(),rn(),sn(),xe(),Ze(),Ve(),z=D(),pn=2e4,cn.__docgenInfo={description:`The item's pinned tab. Submitting the brief opens the item's session and starts its work the first
time. Only you switch the step.`,methods:[],displayName:`ItemTab`,props:{item:{required:!0,tsType:{name:`Item`},description:``},flow:{required:!0,tsType:{name:`union`,raw:`Flow | null`,elements:[{name:`Flow`},{name:`null`}]},description:``},view:{required:!0,tsType:{name:`union`,raw:`View | undefined`,elements:[{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},{name:`undefined`}]},description:``},onView:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(v: View) => void`,signature:{arguments:[{type:{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},name:`v`}],return:{name:`void`}}},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows (App owns it), and how to show another session there.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget, opts?: { answer?: boolean }) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`},{type:{name:`signature`,type:`object`,raw:`{ answer?: boolean }`,signature:{properties:[{key:`answer`,value:{name:`boolean`,required:!1}}]}},name:`opts`}],return:{name:`void`}}},description:"`answer`: opened by Answer, to type into its dialog."},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`A doc changed here (a save, submit or restore): read it again.`},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`Approving the plan with clear context started a new session: attach the Claude panel to it.`}}}})))()}function hn({item:e,states:t,shown:n,onShow:r}){let i=He(t,e);if(!i)return(0,B.jsxs)(`div`,{className:`session-tree empty`,children:[(0,B.jsx)(`p`,{className:`muted`,children:`No Claude session is running for this item.`}),(0,B.jsx)(`button`,{onClick:()=>r({kind:`worker`,slug:e.slug}),children:`Open the session in the Claude panel`})]});let a=e=>{let t=Ke(e.target,n);return(0,B.jsxs)(`li`,{children:[(0,B.jsxs)(`button`,{className:`session-node ${t?`on`:``}`,"aria-current":t?`true`:void 0,onClick:()=>r(e.target),title:t?`Shown in the Claude panel`:`Show in the Claude panel`,children:[(0,B.jsx)(`span`,{className:`dot ${e.status===`working`?`busy pulse`:e.status===`blocked`?`err`:e.status===`unknown`?``:`ok`}`}),(0,B.jsx)(`span`,{className:`session-label`,children:e.label}),e.reason&&(0,B.jsx)(`span`,{className:`session-reason`,title:e.reason,children:e.reason}),(0,B.jsx)(`span`,{className:`session-status muted`,children:yn[e.status]})]}),e.children.length>0&&(0,B.jsx)(`ul`,{children:e.children.map(a)})]},e.agent||e.label)};return(0,B.jsx)(`nav`,{className:`session-tree`,"aria-label":`The item's sessions`,children:(0,B.jsx)(`ul`,{children:a(i)})})}function gn(e){return(e.status===`unknown`?0:1)+e.children.reduce((e,t)=>e+gn(t),0)}function _n(e){let[t,n]=(0,vn.useState)(!1),r=(0,vn.useRef)(null),i=He(e.states,e.item),a=i?gn(i):0,o=i?[i,...i.children].some(e=>e.status===`blocked`):!1;return(0,vn.useEffect)(()=>{if(!t)return;let e=e=>{r.current&&!r.current.contains(e.target)&&n(!1)};return document.addEventListener(`mousedown`,e),()=>document.removeEventListener(`mousedown`,e)},[t]),(0,B.jsxs)(`div`,{className:`sessions-menu`,ref:r,children:[(0,B.jsxs)(`button`,{className:`link ${t?`on`:``}`,"aria-expanded":t,"aria-haspopup":`true`,onClick:()=>n(e=>!e),title:`The item's Claude sessions`,children:[o&&(0,B.jsx)(`span`,{className:`dot err`,"aria-label":`A session is waiting on you`}),`Sessions`,a?` (${a})`:``]}),t&&(0,B.jsx)(`div`,{className:`sessions-pop`,children:(0,B.jsx)(hn,{item:e.item,states:e.states,shown:e.shown,onShow:t=>{e.onShow(t),n(!1)}})})]})}var vn,B,yn;function bn(){return(bn=e((()=>{vn=f(),Ve(),B=D(),yn={working:`working`,blocked:`waiting on you`,idle:`idle`,done:`idle`,unknown:`not running`},hn.__docgenInfo={description:``,methods:[],displayName:`SessionTree`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows now.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}},_n.__docgenInfo={description:`The Claude panel's Sessions switcher: how many of the item's sessions run, and the tree of them to
pick from. Picking one shows it in the panel and closes the list.`,methods:[],displayName:`SessionsMenu`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:``},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}}})))()}var V,xn,Sn,Cn,wn,Tn,En;function Dn(){return(Dn=e((()=>{V=D(),xn=({size:e=16,children:t})=>(0,V.jsx)(`svg`,{width:e,height:e,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:2,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":!0,focusable:`false`,children:t}),Sn=e=>(0,V.jsxs)(xn,{...e,children:[(0,V.jsx)(`rect`,{x:`3`,y:`4`,width:`18`,height:`16`,rx:`2`}),(0,V.jsx)(`path`,{d:`M9 4v16`})]}),Cn=e=>(0,V.jsx)(xn,{...e,children:(0,V.jsx)(`path`,{d:`M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z`})}),wn=e=>(0,V.jsx)(xn,{...e,children:(0,V.jsx)(`path`,{d:`M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z`})}),Tn=e=>(0,V.jsxs)(xn,{...e,children:[(0,V.jsx)(`path`,{d:`M4 17l6-5-6-5`}),(0,V.jsx)(`path`,{d:`M12 19h8`})]}),En=e=>(0,V.jsx)(xn,{...e,children:(0,V.jsx)(`path`,{d:`M3 5h18l-7 8v6l-4 2v-8z`})}),Sn.__docgenInfo={description:`A window with its left panel marked: the Docket panel.`,methods:[],displayName:`PanelLeftIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Cn.__docgenInfo={description:`A speech bubble: the Claude panel.`,methods:[],displayName:`ChatIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},wn.__docgenInfo={description:`A folder: the file tree.`,methods:[],displayName:`FolderIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Tn.__docgenInfo={description:`A prompt: the terminal.`,methods:[],displayName:`TerminalIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},En.__docgenInfo={description:`A funnel: the docket panel's filters.`,methods:[],displayName:`FilterIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}}})))()}function On(){let[e,t]=(0,jn.useState)(null),[n,r]=(0,jn.useState)(()=>localStorage.getItem(Mn));(0,jn.useEffect)(()=>{let e=!1,n=le(`update-status`,n=>{e=!0,t(n.payload)});return w.updateStatus().then(n=>e||t(n)),()=>void n.then(e=>e())},[]);let i=e&&e.state!==`off`&&e.state!==`current`?e:null;return{status:i,folded:!!i&&n===Nn(i),setFolded:e=>{let t=e&&i?Nn(i):``;localStorage.setItem(Mn,t),r(t)}}}function kn({update:{status:e,folded:t,setFolded:n}}){if(!e||t)return null;let r=e.state===`available`?e.count-e.titles.length:0;return(0,H.jsxs)(`section`,{className:`update-popup`,role:`status`,"aria-label":Pn[e.state],children:[(0,H.jsxs)(`strong`,{children:[Pn[e.state],e.state===`available`&&e.count>0&&(0,H.jsxs)(`span`,{className:`muted`,children:[` · `,e.count===1?`1 change`:`${e.count} changes`]})]}),e.state===`available`&&(0,H.jsxs)(H.Fragment,{children:[e.titles.length>0&&(0,H.jsxs)(`ul`,{children:[e.titles.map((e,t)=>(0,H.jsx)(`li`,{title:e,children:e},t)),r>0&&(0,H.jsxs)(`li`,{className:`muted`,children:[`and `,r,` more`]})]}),(0,H.jsx)(`p`,{className:`muted`,children:`Docket builds the update, then restarts. Claude sessions keep running; terminals close.`})]}),e.state===`updating`&&(0,H.jsxs)(H.Fragment,{children:[(0,H.jsxs)(`p`,{children:[e.step,`…`]}),(0,H.jsx)(`p`,{className:`muted`,children:`You can keep working. Docket restarts when it's ready. Claude sessions keep running; terminals close.`})]}),e.state===`failed`&&(0,H.jsxs)(H.Fragment,{children:[(0,H.jsx)(`p`,{children:`You're still on the version you had.`}),(0,H.jsx)(`pre`,{children:e.message})]}),(0,H.jsxs)(`div`,{className:`update-actions`,children:[e.state===`failed`&&(0,H.jsx)(`button`,{onClick:()=>Ae(e.log),children:`Show log`}),(0,H.jsx)(`button`,{onClick:()=>n(!0),children:e.state===`updating`?`Hide`:`Later`}),e.state!==`updating`&&(0,H.jsx)(`button`,{className:`primary`,onClick:()=>w.installUpdate(),children:e.state===`failed`?`Retry`:`Update`})]})]})}function An({update:{status:e,folded:t,setFolded:n}}){return!e||!t?null:(0,H.jsx)(`button`,{className:`update-button`,onClick:()=>n(!1),children:e.state===`available`?`Update`:e.state===`updating`?`Updating…`:`Update failed`})}var jn,H,Mn,Nn,Pn;function Fn(){return(Fn=e((()=>{jn=f(),t(),De(),y(),H=D(),Mn=`docket.updateFolded`,Nn=e=>e.state===`failed`?`failed:${e.commit}`:e.commit,Pn={available:`Update available`,updating:`Updating Docket`,failed:`Update failed`},kn.__docgenInfo={description:``,methods:[],displayName:`UpdatePopup`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}},An.__docgenInfo={description:`Stands in for the folded popup, in the bottom bar.`,methods:[],displayName:`UpdateButton`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}}})))()}function In({items:e,onDocket:t,onOpen:n}){let[r,i]=(0,Ln.useState)([]),[a,o]=(0,Ln.useState)([]),[s,l]=(0,Ln.useState)([]),u=(0,Ln.useCallback)(()=>{w.listSources().then(i),w.listDockets().then(o),w.listWorkspaces().then(l)},[]);(0,Ln.useEffect)(()=>{u();let e=[le(`sources-changed`,u),le(`dockets-changed`,u)];return()=>e.forEach(e=>e.then(e=>e()))},[u]);let f=t=>e.filter(t).length,p=[...c.map(e=>[d[e].toLowerCase(),f(t=>t.status===e)]),[`with a session`,f(e=>!!e.session)],[`closed at source`,f(e=>e.sourceState===`closed`&&re(e.status))]];return(0,U.jsxs)(`div`,{className:`page home`,children:[(0,U.jsx)(`h2`,{children:`All dockets`}),(0,U.jsx)(`p`,{className:`muted`,children:`Each docket is a queue filled by its sources, and each source names the workspace its items are worked in. Pick a docket to manage it with Claude, or an item in the queue to work on it.`}),(0,U.jsx)(`div`,{className:`stats`,children:p.map(([e,t])=>(0,U.jsxs)(`div`,{className:`stat`,children:[(0,U.jsx)(`strong`,{children:t}),(0,U.jsx)(`span`,{children:e})]},e))}),a.length?a.map(e=>(0,U.jsxs)(`section`,{className:`docket-summary`,children:[(0,U.jsxs)(`h3`,{className:`link-head`,onClick:()=>t(e.name),children:[(0,U.jsx)(`span`,{className:`dot ${ot(e.name,r,s)}`}),e.name,(0,U.jsxs)(`span`,{className:`muted`,children:[` `,`· `,f(t=>t.docket?.name===e.name&&t.status===`triage`),` to triage ·`,` `,f(t=>t.docket?.name===e.name&&re(t.status)),` active ·`,` `,[...new Set(r.filter(t=>t.docket===e.name&&t.workspace).map(e=>e.workspace))].join(`, `)||`no workspace`]})]}),(0,U.jsx)(`ul`,{className:`home-list`,children:r.filter(t=>t.docket===e.name).map(t=>(0,U.jsxs)(`li`,{onClick:()=>n({kind:`source`,docket:e.name,name:t.name}),children:[(0,U.jsx)(`span`,{className:`dot ${et(t)}`}),t.name,(0,U.jsxs)(`span`,{className:`muted`,children:[` `,`· `,t.plugin,t.paused?` · paused`:``,t.status.lastError?` · ${t.status.lastError}`:``]})]},t.name))})]},e.name)):(0,U.jsx)(`p`,{className:`muted`,children:`No dockets yet. Make one with + at the top of the queue.`})]})}var Ln,U;function Rn(){return(Rn=e((()=>{Ln=f(),t(),y(),at(),U=D(),In.__docgenInfo={description:`Every docket at a glance: what's in each and how its sources are doing. Pick one to manage it.`,methods:[],displayName:`AllDocketsPage`,props:{items:{required:!0,tsType:{name:`Array`,elements:[{name:`Item`}],raw:`Item[]`},description:``},onDocket:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(name: string) => void`,signature:{arguments:[{type:{name:`string`},name:`name`}],return:{name:`void`}}},description:``},onOpen:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(p: Page) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "home" }
| { kind: "item" }
| { kind: "settings" }
| { kind: "new-docket" }
| { kind: "source"; docket: string; name: string | null }
| { kind: "workspace"; name: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "home" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"home"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "item" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"item"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "settings" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"settings"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "new-docket" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"new-docket"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "source"; docket: string; name: string | null }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"source"`,required:!0}},{key:`docket`,value:{name:`string`,required:!0}},{key:`name`,value:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}],required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "workspace"; name: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"workspace"`,required:!0}},{key:`name`,value:{name:`string`,required:!0}}]}}]},name:`p`}],return:{name:`void`}}},description:``}}}})))()}function zn({area:e,edge:t,size:n,min:r,max:i,onResize:a,onDone:o,label:s}){let c=(0,Bn.useRef)(null),l=t===`top`,u=t===`right`?1:-1,d=e=>l?e.clientY:e.clientX;return(0,Vn.jsx)(`div`,{className:`splitter ${t}`,style:{gridArea:e},role:`separator`,"aria-orientation":l?`horizontal`:`vertical`,"aria-label":s,onPointerDown:e=>{e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),c.current={start:d(e),size:n},document.body.classList.add(l?`resizing-v`:`resizing-h`)},onPointerMove:e=>{let t=c.current;t&&a(Math.round(Math.min(i,Math.max(r,t.size+u*(d(e)-t.start)))))},onPointerUp:e=>{c.current&&(c.current=null,e.currentTarget.releasePointerCapture(e.pointerId),document.body.classList.remove(`resizing-v`,`resizing-h`),o())}})}var Bn,Vn;function Hn(){return(Hn=e((()=>{Bn=f(),Vn=D(),zn.__docgenInfo={description:"A drag handle on one edge of a grid area. Dragging changes that panel's size in px.\n`edge` is the side of the area the handle sits on; dragging away from the panel grows it.",methods:[],displayName:`Splitter`,props:{area:{required:!0,tsType:{name:`string`},description:``},edge:{required:!0,tsType:{name:`union`,raw:`"left" | "right" | "top"`,elements:[{name:`literal`,value:`"left"`},{name:`literal`,value:`"right"`},{name:`literal`,value:`"top"`}]},description:``},size:{required:!0,tsType:{name:`number`},description:``},min:{required:!0,tsType:{name:`number`},description:``},max:{required:!0,tsType:{name:`number`},description:``},onResize:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(px: number) => void`,signature:{arguments:[{type:{name:`number`},name:`px`}],return:{name:`void`}}},description:``},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},label:{required:!0,tsType:{name:`string`},description:``}}}})))()}function Un(e,t,n=null){if(e.kind===`settings`||e.kind===`workspace`)return{key:`settings`,spec:{kind:`settings-shell`}};let r=e=>({key:`docket:${e}`,spec:{kind:`docket-shell`,name:e}});if(e.kind===`source`)return r(e.docket);if(e.kind===`home`&&n)return r(n);if(e.kind===`item`&&t){let e=t.docket?.dirs[0]??t.docket?.cwd??``;return{key:`item:${t.slug}:${e}`,spec:{kind:`shell`,slug:t.slug}}}return{key:`home`,spec:{kind:`home`}}}function Wn(e,t,n=8){let r=t.key.startsWith(`item:`)?t.key.split(`:`).slice(0,2).join(`:`)+`:`:null;return[t,...e.filter(e=>e.key!==t.key&&!(r&&e.key.startsWith(r)))].slice(0,n)}function Gn(){return(Gn=e((()=>{})))()}function Kn(e,t,n=100){if(Jn(Xn(e),t))return e;let r=[...e.list.slice(0,e.at+1),t].slice(-n);return{list:r,at:r.length-1}}function qn(e,t){if(Jn(Xn(e),t))return e;let n=[...e.list];return n[e.at]=t,{list:n,at:e.at}}var Jn,Yn,Xn,Zn,Qn,$n,er;function tr(){return(tr=e((()=>{Jn=(e,t)=>!!e&&e.ctx===t.ctx&&e.tab===t.tab,Yn=e=>({list:[e],at:0}),Xn=e=>e.list[e.at],Zn=e=>e.at>0,Qn=e=>e.at<e.list.length-1,$n=e=>Zn(e)?{...e,at:e.at-1}:e,er=e=>Qn(e)?{...e,at:e.at+1}:e})))()}function nr(){let e=tt(!0,w.openOrchestrator);return(0,G.jsx)(mt,{session:e.session,onRetry:e.open,onExit:e.ended})}function rr(e,t){(0,W.useEffect)(()=>{let n,r=le(e,()=>{clearTimeout(n),n=window.setTimeout(t,150)});return()=>{clearTimeout(n),r.then(e=>e())}},[e,t])}function ir({name:e,on:t,onClick:n,icon:r,disabled:i}){return(0,G.jsx)(`button`,{className:`icon-toggle ${t?`on`:``}`,onClick:n,disabled:i,title:e,"aria-label":e,"aria-pressed":t,children:r})}function ar(e,t){let[n,r]=(0,W.useState)(()=>{let n=localStorage.getItem(e);return n===null?t:n===`1`});return[n,()=>r(t=>(localStorage.setItem(e,t?`0`:`1`),!t))]}function or(e,t){try{return JSON.parse(localStorage.getItem(e)??`null`)??t}catch{return t}}function sr(){try{return{...lr,...JSON.parse(localStorage.getItem(`docket.layout`)??`{}`)}}catch{return lr}}function cr(){let[e,t]=(0,W.useState)([]),[n,r]=(0,W.useState)(null),[i,a]=(0,W.useState)(null),[o,s]=(0,W.useState)([]),[c,l]=(0,W.useState)({}),[u,d]=(0,W.useState)(()=>or(`docket.views`,{})),[f,p]=(0,W.useState)({state:`none`}),[h,g]=(0,W.useState)(null),ee=async(e,t)=>{g(e);try{await t()}catch(e){p({state:`error`,msg:String(e)})}finally{g(t=>t===e?null:t)}},[te,ne]=(0,W.useState)(ze),[_,v]=(0,W.useState)(!0),[y,ie]=(0,W.useState)(null),[ae,b]=(0,W.useState)({}),oe=y??[],[se,ce]=(0,W.useState)(()=>localStorage.getItem(`docket.docket`)??``),ue=e=>{localStorage.setItem(`docket.docket`,e),ce(e)},de=e.some(e=>!e.docket),fe=[...oe].sort((e,t)=>e.name.localeCompare(t.name))[0]?.name??``,pe=se===`\0none`&&de?Qe:y?oe.length?oe.some(e=>e.name===se)?se:fe:``:se===`\0none`?``:se,[me]=(0,W.useState)(()=>{let e=or(`docket.openTabs`,[]),t=localStorage.getItem(`docket.activeTab`);return{open:e,ctx:t!==null&&e.includes(t)?t:e[0]??``}}),he=(0,W.useRef)(!1),[x,ge]=(0,W.useState)(me.open),[_e,S]=(0,W.useState)(()=>Yn({ctx:me.ctx,tab:me.ctx})),C=Xn(_e);(0,W.useEffect)(()=>localStorage.setItem(`docket.openTabs`,JSON.stringify(x)),[x]),(0,W.useEffect)(()=>localStorage.setItem(`docket.activeTab`,C.ctx),[C.ctx]),(0,W.useEffect)(()=>localStorage.setItem(`docket.views`,JSON.stringify(u)),[u]);let ve=vt(C.ctx),T=C.ctx?ve.slug:null,E=T!==null,ye=C.ctx?ve.page:{kind:`home`},be=ve.docket===`\0none`?null:ve.docket,xe=C.ctx===Et,Se=On(),[Ce,we]=ar(`docket.queue`,!0),[Te,Ee]=ar(`docket.filters`,!0),[De,Oe]=ar(`docket.chat`,!0),[ke,Ae]=ar(`docket.shell`,!0),[Ne,Pe]=(0,W.useState)([]),[Fe,Ie]=(0,W.useState)(sr),D=e=>t=>Ie(n=>({...n,[e]:t})),Re=()=>Ie(e=>(localStorage.setItem(`docket.layout`,JSON.stringify(e)),e)),Ve=e=>{if(!e.ctx)return;ge(t=>xt(t,e.ctx));let{page:t,docket:n}=vt(e.ctx);e.ctx.startsWith(`docket:`)?ue(e.ctx.slice(7)):t.kind===`source`&&n&&ue(n)},He=(e,t=!1)=>{Ve(e),S(n=>t?qn(n,e):Kn(n,e))},Ue=(e,t=!1)=>He({ctx:e,tab:e},t),We=e=>{let t=e(_e);t!==_e&&(Ve(Xn(t)),S(t))},Ge=()=>We($n),Ke=()=>We(er),Je=e=>Ue(wt(e)),Ye=e=>Ue(Tt(e)),Xe=e=>{e.kind!==`item`&&Ue(yt(e,pe))},Ze=e=>He({ctx:C.ctx,tab:e}),$e=e=>{let{open:t,next:n}=St(x,e);ge(t),C.ctx===e&&He({ctx:n,tab:n})},et=e=>{let t=x.includes(e)?e:x[0]??``;He({ctx:t,tab:t},!0)},tt=e=>{e.kind===`source`&&e.name&&C.ctx===`source:${e.docket}:`&&ge(e=>e.filter(e=>e!==C.ctx)),Xe(e)},it={goBack:Ge,goForward:Ke},at=(0,W.useRef)(it);at.current=it,(0,W.useEffect)(()=>{let e=e=>{if(!(!(e.metaKey||e.ctrlKey)||e.altKey||e.shiftKey)){if(e.key===`[`)at.current.goBack();else if(e.key===`]`)at.current.goForward();else return;e.preventDefault()}};return window.addEventListener(`keydown`,e),()=>window.removeEventListener(`keydown`,e)},[]);let O=e.find(e=>e.slug===T)??null,[ft,pt]=ar(`docket.files`,!1),mt=(0,W.useRef)(null),ht=(0,W.useCallback)(()=>{w.listItems().then(t),w.itemProgress().then(l)},[]),_t=(0,W.useCallback)(()=>{T&&(w.readSelection(T).then(r),w.readFlow(T).then(a))},[T]);(0,W.useEffect)(ht,[ht]),(0,W.useEffect)(()=>{a(null)},[T]),(0,W.useEffect)(()=>{w.agentStatuses().then(e=>s(e??[]));let e=le(`agent-status`,e=>s(e.payload));return()=>void e.then(e=>e())},[]),(0,W.useEffect)(_t,[_t]),rr(`items-changed`,ht),rr(`items-changed`,_t);let Ct=(0,W.useCallback)(()=>{w.listDockets().then(ie)},[]),Dt=(0,W.useCallback)(()=>{Promise.all([w.listDockets(),w.listSources(),w.listWorkspaces()]).then(([e,t,n])=>b(Object.fromEntries(e.map(e=>[e.name,ot(e.name,t,n)])))).catch(()=>{})},[]);(0,W.useEffect)(Dt,[Dt]),rr(`dockets-changed`,Dt),rr(`sources-changed`,Dt),(0,W.useEffect)(()=>{if(!y)return;let e=new Set(y.map(e=>e.name)),t=t=>{let n=vt(t).docket;return!n||n===`\0none`||e.has(n)},n=Tt(pe),r=!he.current;he.current=!0;let i=C.ctx&&!t(C.ctx)||r&&!C.ctx;ge(e=>{let a=e.filter(t);return i||r&&!a.length?xt(a,n):a.length===e.length?e:a}),S(e=>{let i=Xn(e);return i.ctx&&!t(i.ctx)||r&&!i.ctx?qn(e,{ctx:n,tab:n}):e})},[y]),(0,W.useEffect)(Ct,[Ct]),rr(`dockets-changed`,Ct);let Ot=E?O?.docket?.name??null:be,kt=E?T:null;(0,W.useEffect)(()=>{w.setFocus(Ot,kt).catch(()=>{})},[Ot,kt]);let At=E?`item:${T}`:``;(0,W.useEffect)(()=>{ne(E&&T?{kind:`worker`,slug:T}:ze),v(!0)},[At]),(0,W.useEffect)(()=>{if(p({state:`none`}),!T)return;let e=!0;return w.sessionAlive(T).then(t=>e&&t&&p({state:`live`,n:Date.now()})),()=>{e=!1}},[T]),(0,W.useEffect)(()=>{T&&f.state===`none`&&o.some(e=>e.slug===T&&!e.task&&e.status!==`unknown`)&&p({state:`live`,n:Date.now()})},[T,o,f]);let jt=()=>{T&&(p({state:`opening`}),w.openItem(T).then(()=>p({state:`live`,n:Date.now()})).catch(e=>p({state:`error`,msg:String(e)})))},Mt=async()=>{if(!O)return;let e=O.docket,t=`End this item's Claude session?

`+(e?.dirs.length?`This deletes the item's working folders:\n${e.dirs.join(`
`)}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`:``)+(e?`The item stays in docket ${e.name} with its notes, brief, plan and review. Opening a session again prepares its folders fresh.`:`Its notes, brief, plan and review are kept.`);if(!await m(t,e?.dirs.length?`End and delete`:`End session`))return;let n=O.slug;await ee(n,async()=>{let t=await w.closeItem(n);if(t.length&&e){if(await m(`Claude has stopped, but the item's working folders couldn't be deleted:\n\n${t.join(`
`)}\n\nYou can fix this (e.g. enable the plugin in Settings) and End session again.

Or end anyway and leave the folders on disk?`,`End anyway`)){let t=await w.closeItem(n,!0);p(t.length?{state:`error`,msg:`Ended. These were left on disk: ${e.dirs.join(`, `)}`}:{state:`none`})}else p({state:`error`,msg:`Cleanup failed: ${t.join(`; `)}`})}else p({state:`none`})}),ht(),_t()},k=async()=>{if(!O)return;let e=`Start this item over?

This ends its session, and deletes:
- your approval of the plan
- the plan and the item doc (their History keeps every version)
- the item's notes
- comments and replies on the docs

`+(O.docket?.dirs.length?`It also deletes the item's working folders:\n${O.docket.dirs.join(`
`)}\n\n`:``)+`The item and its source text stay. Start then plans it afresh.`;await m(e,`Start over`)&&(await ee(O.slug,async()=>{let e=await w.startOver(O.slug);p(e.length?{state:`error`,msg:`Started over, but cleanup failed: ${e.join(`; `)}`}:{state:`none`})}),ht(),_t())},A=e=>{T&&w.saveSelection(T,e).then(()=>r(e))},Nt=e=>{let t=f,n=o.some(t=>t.slug===e.slug&&!t.task);return h===e.slug?(0,G.jsx)(`div`,{className:`chat-empty`,children:(0,G.jsx)(`p`,{children:`Ending the item's session…`})}):t.state===`live`?(0,G.jsx)(gt,{spec:{kind:`chat`,slug:e.slug},onExit:()=>p({state:`ended`})},`chat-${e.slug}-${t.n}`):(0,G.jsxs)(`div`,{className:`chat-empty`,children:[t.state===`opening`&&(0,G.jsx)(`p`,{children:`Starting the item's session…`}),t.state===`error`&&(0,G.jsx)(`p`,{className:`error`,children:t.msg}),t.state===`ended`&&(0,G.jsx)(`p`,{children:`The view detached or the item's session ended.`}),t.state===`none`&&(0,G.jsx)(`p`,{children:`The item's Claude session plans the work in plan mode, builds it once you approve, and keeps the item doc. Submit the item's brief to start its work, or open it here and talk to it. Docket, above, goes back to the orchestrator.`}),t.state!==`opening`&&(0,G.jsx)(`div`,{className:`start-row`,children:(0,G.jsx)(`button`,{className:`primary`,onClick:jt,children:t.state===`ended`||n?`Reopen session`:`Open session`})}),e.docket?(0,G.jsxs)(`p`,{className:`hint`,children:[`Runs in docket `,(0,G.jsx)(`strong`,{children:e.docket.name}),` · `,(0,G.jsx)(`code`,{children:e.docket.cwd}),e.docket.dirs.length===0&&` · its workspace prepares what it needs (e.g. a worktree) when the session starts`,e.docket.dirs.length>0&&(0,G.jsxs)(G.Fragment,{children:[` `,`with access to`,` `,e.docket.dirs.map((e,t)=>(0,G.jsxs)(`span`,{children:[t?`, `:``,(0,G.jsx)(`code`,{children:e})]},e))]})]}):(0,G.jsx)(`p`,{className:`hint`,children:`Runs in the item's own folder: it is in no docket (its source is gone).`})]})},Pt=(e,t)=>{ne(e),v(!t?.answer),De||Oe()},Ft=E?O:null,j=Le(te,Ft),It=(0,G.jsxs)(`div`,{className:`chat-head`,children:[(0,G.jsx)(`nav`,{className:`crumbs`,"aria-label":`Claude sessions`,children:Be(j,Ft).map((e,t)=>(0,G.jsxs)(W.Fragment,{children:[t>0&&(0,G.jsx)(`span`,{className:`crumb-sep`,children:`›`}),(0,G.jsx)(`button`,{className:`link crumb ${e.current?`on`:``}`,"aria-current":e.current?`page`:void 0,"aria-label":e.aria,title:e.title,onClick:()=>ne(e.target),children:e.label})]},t))}),Ft&&(0,G.jsx)(_n,{item:Ft,states:o,shown:j,onShow:ne}),j.kind===`worker`&&O&&(0,G.jsxs)(G.Fragment,{children:[O.sourceState===`closed`&&(0,G.jsx)(`span`,{className:`badge warn`,children:`closed at source`}),(f.state===`live`||O.session||!!O.docket?.dirs.length)&&f.state!==`opening`&&h!==O.slug&&(0,G.jsx)(`button`,{className:`end-session`,onClick:Mt,title:`End the item's session and delete its working folders`,children:`End session`}),f.state!==`opening`&&h!==O.slug&&(i?.started||i?.doc!=null||f.state===`live`||!!O.session)&&(0,G.jsx)(`button`,{className:`end-session`,onClick:k,title:`End the session and forget its plan, doc, notes and comments, to plan the item afresh`,children:`Start over`})]}),j.kind===`task`&&(0,G.jsx)(`button`,{className:`link watch-toggle`,"aria-pressed":_,onClick:()=>v(e=>!e),title:_?`Type into the session, to answer a dialog`:`Watch the session read-only: no typing, no resizing it`,children:_?`Type`:`Watch`}),(0,G.jsx)(`button`,{className:`link hide-chat`,onClick:Oe,title:`Hide the Claude panel`,"aria-label":`Hide the Claude panel`,children:`«`})]}),Lt=O&&(0,G.jsxs)(G.Fragment,{children:[n&&(0,G.jsxs)(`div`,{className:`chip`,title:n.text,children:[(0,G.jsxs)(`span`,{children:[`Highlight`,n.heading?` · ${n.heading}`:n.doc.startsWith(`/`)?` · ${n.doc.split(`/`).pop()}`:``,`: “`,n.text.slice(0,80),n.text.length>80?`…`:``,`” — goes with your next message to the item's session`]}),(0,G.jsx)(`button`,{onClick:()=>w.clearSelection(O.slug).then(()=>r(null)),"aria-label":`Clear highlight`,children:`×`})]}),(0,G.jsx)(`div`,{className:`chat-pane`,children:Nt(O)})]}),Rt=Un(ye,O,be);ke&&Ne[0]?.key!==Rt.key&&Pe(Wn(Ne,Rt));let zt=C.ctx?E?O?{loadRoots:()=>w.itemRoots(O.slug),rootsKey:`${O.slug}:${JSON.stringify(O.docket)}`,guardDataDir:!0,bound:!!O.docket}:null:{loadRoots:()=>y?w.docketRoots(be).then(e=>(mt.current=e[0]?.path??null,e)):Promise.resolve([]),rootsKey:`${C.ctx}:${!!y}`,guardDataDir:!1,bound:!0,showInTree:e=>!!mt.current&&Me(mt.current,e,be?`docket`:`all`)}:null,Bt=ft&&!!zt,Vt=ke,M=[];De&&M.push([`chat`,`${Fe.chat}px`]),M.push([`viewer`,`minmax(0, 1fr)`]),Bt&&M.push([`files`,`${Fe.files}px`]);let N=e=>`"${M.map(([t])=>t===`viewer`?e:t).join(` `)}"`,Ht={gridTemplateColumns:M.map(([,e])=>e).join(` `),gridTemplateRows:Vt?`minmax(0, 1fr) ${Fe.shell}px`:`minmax(0, 1fr)`,gridTemplateAreas:Vt?`${N(`viewer`)} ${N(`shell`)}`:N(`viewer`)},Ut=Math.max(240,Math.round(window.innerWidth*.6)),Wt=C.ctx?bt(C.ctx,e,Qe):`Docket`,P={canBack:Zn(_e),canForward:Qn(_e),back:Ge,forward:Ke},F=t=>{let{page:n,slug:r,docket:a}=vt(t);if(r!==null){let t=e.find(e=>e.slug===r);return t?(0,G.jsx)(cn,{item:t,flow:i,view:u[t.slug],onView:e=>d(n=>({...n,[t.slug]:e})),states:o,shown:j,onShow:Pt,onChanged:_t,onRestarted:()=>p({state:`live`,n:Date.now()})}):(0,G.jsx)(`div`,{className:`placeholder`,children:`This item is no longer in the queue.`})}let s=a===`\0none`?null:a;return(0,G.jsx)(`div`,{className:`page-area`,children:n.kind===`settings`?(0,G.jsx)(lt,{onOpen:Xe,onFile:Ze}):n.kind===`new-docket`?(0,G.jsx)(ct,{onCreated:async e=>{ie(await w.listDockets()),ge(e=>e.filter(e=>e!==t)),Ye(e)},onCancel:()=>$e(t)}):n.kind===`source`?(0,G.jsx)(rt,{docket:n.docket,name:n.name,onOpen:tt,onDocket:Ye,onGone:()=>$e(t)}):n.kind===`workspace`?(0,G.jsx)(dt,{name:n.name,onFile:Ze,onGone:()=>$e(t)}):s?(0,G.jsx)(nt,{name:s,items:e,onOpen:Xe,onGone:()=>$e(t)},s):(0,G.jsx)(In,{items:e,onDocket:Ye,onOpen:Xe})})},Gt=x.map(t=>({id:t,label:bt(t,e,Qe),render:()=>F(t)})),Kt=e.filter(e=>e.status===`triage`).length,qt=e.filter(e=>re(e.status)).length;return(0,G.jsxs)(`div`,{className:`app`,style:{gridTemplateColumns:Ce?`${Fe.queue}px minmax(0, 1fr)`:`0 minmax(0, 1fr)`},children:[(0,G.jsxs)(`div`,{className:`docket-panel`,hidden:!Ce,children:[(0,G.jsxs)(`div`,{className:`bar top`,children:[(0,G.jsx)(`strong`,{children:`Docket`}),(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(ir,{name:`Filters`,on:Te,onClick:Ee,icon:(0,G.jsx)(En,{})}),(0,G.jsx)(`button`,{className:`link new-docket`,"aria-label":`New docket`,title:`New docket`,onClick:()=>Xe({kind:`new-docket`}),children:`+`})]})]}),(0,G.jsx)(qe,{items:e,dockets:oe,dots:ae,docket:pe,states:o,progress:c,showFilters:Te,onDocket:Ye,home:!E,selected:E?T:null,onSelect:Je}),(0,G.jsx)(`div`,{className:`bar bottom`,children:(0,G.jsxs)(`span`,{className:`muted`,children:[Kt,` to triage · `,qt,` active`]})})]}),Ce&&(0,G.jsx)(zn,{area:`docket`,edge:`right`,label:`Resize queue`,size:Fe.queue,min:200,max:Ut,onResize:D(`queue`),onDone:Re}),(0,G.jsxs)(`div`,{className:`main-panel`,children:[(0,G.jsxs)(`div`,{className:`bar top`,children:[(0,G.jsx)(`span`,{className:`bar-title`,title:Wt,children:Wt}),(0,G.jsx)(`div`,{className:`bar-actions`,children:(0,G.jsx)(`button`,{className:xe?`on`:``,onClick:()=>Ue(Et),children:`⚙ Settings`})})]}),!xe&&(0,G.jsx)(ut,{onOpen:()=>(st(`tools`),Ue(`settings`))}),(0,G.jsxs)(`main`,{className:`work`,style:Ht,children:[(0,G.jsx)(je,{tabs:Gt,ctx:C.ctx||null,files:zt,active:C.tab,onActivate:(e,t)=>He({ctx:e,tab:t}),onClose:$e,onFileGone:et,showFiles:ft,nav:P,onSelect:A}),Ne.map(e=>(0,G.jsx)(`section`,{className:`shell`,"data-shell":e.key,hidden:!ke||e.key!==Rt.key,children:(0,G.jsx)(gt,{spec:e.spec})},e.key)),Bt&&(0,G.jsx)(zn,{area:`files`,edge:`left`,label:`Resize files`,size:Fe.files,min:140,max:Ut,onResize:D(`files`),onDone:Re}),Vt&&(0,G.jsx)(zn,{area:`shell`,edge:`top`,label:`Resize terminal`,size:Fe.shell,min:80,max:Math.max(120,window.innerHeight-240),onResize:D(`shell`),onDone:Re}),De&&(0,G.jsx)(zn,{area:`chat`,edge:`right`,label:`Resize Claude panel`,size:Fe.chat,min:280,max:Ut,onResize:D(`chat`),onDone:Re}),De&&(0,G.jsxs)(`section`,{className:`chat`,children:[It,(0,G.jsx)(`div`,{className:`chat-pane`,hidden:j.kind!==`orchestrator`,children:(0,G.jsx)(nr,{})}),j.kind===`worker`&&Lt,j.kind===`task`&&(0,G.jsx)(`div`,{className:`chat-pane`,children:(0,G.jsx)(gt,{spec:{kind:`agent`,agent:j.agent},watch:_,onExit:()=>ne({kind:`worker`,slug:j.slug})},`${j.agent}-${_}`)})]})]}),(0,G.jsxs)(`div`,{className:`bar bottom`,children:[(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(ir,{name:`Docket`,on:Ce,onClick:we,icon:(0,G.jsx)(Sn,{})}),(0,G.jsx)(ir,{name:`Claude`,on:De,onClick:Oe,icon:(0,G.jsx)(Cn,{})})]}),(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(An,{update:Se}),(0,G.jsx)(ir,{name:`Files`,on:Bt,onClick:pt,disabled:E&&!O,icon:(0,G.jsx)(wn,{})}),(0,G.jsx)(ir,{name:`Terminal`,on:ke,onClick:Ae,icon:(0,G.jsx)(Tn,{})})]})]})]}),(0,G.jsx)(kn,{update:Se})]})}var W,G,lr;function ur(){return(ur=e((()=>{W=f(),t(),y(),Ve(),Ot(),Xe(),Pe(),mn(),bn(),_t(),it(),O(),Dn(),ht(),ft(),pt(),Fn(),Rn(),Hn(),Gn(),s(),Fe(),at(),tr(),G=D(),lr={queue:300,files:240,chat:520,shell:220},cr.__docgenInfo={description:``,methods:[],displayName:`App`}})))()}async function K(){await dr(()=>q(_e(window.__shots)).toBe(!0),{timeout:15e3})}var q,J,dr,Y,fr,X,pr,Z,Q,$,mr,hr,gr,_r,vr,yr,br,xr,Sr,Cr,wr,Tr,Er,Dr,Or,kr,Ar,jr,Mr,Nr,Pr,Fr,Ir,Lr,Rr,zr,Br,Vr,Hr,Ur,Wr,Gr,Kr,qr,Jr,Yr;function Xr(){return(Xr=e((()=>{ur(),g(),pe(),t(),{expect:q,userEvent:J,waitFor:dr,within:Y}=__STORYBOOK_MODULE_TEST__,fr={title:`Screens/App`,component:cr,parameters:{docs:{description:{component:`The whole app against the fake backend: what you see in Docket, with scripted Claude sessions.`}}}},X=e=>({demo:e}),pr=()=>void h(`items-changed`),Z={"docket.docket":`web-app`},Q=`~/.docket/sessions/orchestrator`,$=`web-app-00000000019c`,mr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),b()]}})},hr=e=>{let t=r(e,`Bump vite`),n=r(e,`Dark mode`),i=r(e,`README`);return{"agent:dk-orchestrator":[E(Q),ce(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),x(`docket - get_focus`),S(`docket: "web-app", item: null`),x(`docket - list_items`,`docket: "web-app", status: "triage"`),S(`2 items: #409 Dark mode for the settings pages, #405 Bump vite`),x(`docket - tag_item`,`docket: "web-app", slug: "${t}", tags: {"area": "deps"}`,e=>{u(e,t,{area:`deps`}),Ce(e,t,`todo`),pr()}),S(`Tagged #405 area=deps; status todo`),x(`docket - tag_item`,`docket: "web-app", slug: "${n}", tags: {"area": "ui", "review": "me"}`,e=>{u(e,n,{area:`ui`,review:`me`}),Ce(e,n,`todo`),pr()}),S(`Tagged #409 area=ui, review=me; status todo`),x(`docket - set_item_status`,`docket: "web-app", slug: "${i}", status: "done"`,e=>{Ce(e,i,`done`),pr()}),S(`#377 is done`),T(`Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done.`),b()]}},gr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),ce(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),b()]}}),play:async()=>K()},_r={parameters:X({storage:Z,transcripts:hr}),play:async({canvasElement:e})=>{await K();let t=Y(e);await dr(()=>q(t.queryByText(`README: local setup is out of date`)).toBeNull())}},vr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),ce(`We don't review design-system PRs here any more. Remove that source.`),x(`docket - list_sources`,`docket: "web-app"`),S(`web-app (github, every 5m)
design-reviews (github, paused)`),ve(`docket - delete_source`,`docket: "web-app", name: "design-reviews"`)]}}),play:async()=>K()},yr={parameters:X({storage:{...Z,"docket.files":`1`},transcripts:e=>{let t=r(e,`Checkout`);return{"agent:dk-orchestrator":[E(Q),b()],[`chat:${t}`]:[E(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),ce(`Review this PR. Anything missing before it merges?`),x(`Read`,`src/cart.ts`),S(`Read 4 lines`),T(`The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes.`),x(`docket - tag_item`,`tags: {"needs": "test"}`,e=>{u(e,t,{needs:`test`}),pr()}),S(`Tagged this item needs=test`),T("I tagged the item `needs=test`. Want me to write the test in the worktree?"),b()],[`shell:${t}`]:[se(`web-app/worktrees/${t.slice(-6)}`,`git log --oneline -3`,`a1f3c9e Restore the cart after re-login
7be21d0 Save the cart per user
5c0d4aa Merge main`),se(`web-app/worktrees/${t.slice(-6)}`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await dr(()=>q(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await J.click(await t.findByRole(`button`,{name:/Sessions/})),q(await t.findByRole(`button`,{name:/Worker/})).toBeTruthy(),await K(),await t.findByText(`needs=test`)}},br={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===$&&!e.task?{...e,status:`blocked`,kind:`permission`,msg:`Bash(npm test -- cart)`}:e)},transcripts:e=>{let t=r(e,`Checkout`);return{"agent:dk-orchestrator":[E(Q),b()],[`chat:${t}`]:[E(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),x(`Edit`,`src/cart.ts`),S(`Updated src/cart.ts with 6 additions`),T(`Run the cart tests`),ve(`Bash`,`npm test -- cart`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Needs you`),await t.findByText(`No, keep building sends them once Claude stops`),q(t.queryByRole(`button`,{name:/^Submit/})).toBeNull(),q(t.queryByRole(`button`,{name:`Answer`})).toBeNull(),await K()}},xr={parameters:br.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),q(e.querySelector(`.needs-you`)?.textContent).toContain(`npm test`),await J.click(await t.findByRole(`button`,{name:`Docket chat`})),await J.click(await t.findByRole(`button`,{name:`Answer`})),await dr(()=>q(t.queryByRole(`button`,{name:`Answer`})).toBeNull()),await K()}},Sr={parameters:X({storage:Z,state:e=>{let t=r(e,`Checkout`);e.agents.push({agent:`dk-${t}-build`,slug:t,task:`build`,status:`blocked`,kind:`permission`,msg:`Bash(gh api repos/acme/web-app/issues/412/timeline)`})},grids:e=>({[`agent:dk-${r(e,`Checkout`)}-build`]:{cols:200,rows:120}}),transcripts:e=>{let t=r(e,`Checkout`);return{"agent:dk-orchestrator":[E(Q),b()],[`agent:dk-${t}-build`]:[E(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),x(`Read`,`src/cart.ts`),S(Array.from({length:90},(e,t)=>`${String(t+1).padStart(3)}  // cart.ts line ${t+1}`).join(`
`)),T(`Look for existing PRs on the issue`),ve(`Bash`,`gh api repos/acme/web-app/issues/412/timeline`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await J.click(await t.findByRole(`button`,{name:/build/})),await t.findByRole(`button`,{name:`build`}),await K();let n=()=>e.querySelector(`section.chat .term.watch`);await dr(()=>q(n().scrollTop).toBeGreaterThan(0))}},Cr={parameters:Sr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await J.click(await t.findByRole(`button`,{name:/build/})),await J.click(await t.findByRole(`button`,{name:`Type`})),await t.findByRole(`button`,{name:`Watch`}),await dr(()=>q(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await K()}},wr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},transcripts:e=>{let t=r(e,`Checkout`);return{"agent:dk-orchestrator":[E(Q),ce(`Where is this one at? Ask it to add a test for the expired-token path.`),x(`docket - get_focus`),S(`docket: "web-app", item: "${t}" (Checkout: keep the cart when the session expires, in progress)`),x(`docket - message_item`,`docket: "web-app", slug: "${t}", text: "Add a test for the expired-token path."`),S(`sent: "${t}"`),T(`It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it.`),b()]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`Docket chat`})),await K()}},Tr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Dark mode for the settings pages`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await t.findByRole(`button`,{name:`Open session`}),await t.findByRole(`button`,{name:`Open the session in the Claude panel`}),await t.findByRole(`button`,{name:`Submit brief`})}},Er={parameters:X({state:e=>void(e.endPending=!0),storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`End session`})),await t.findByText(`Ending the item's session…`),q(t.queryByRole(`button`,{name:/(re)?open session|end session|start over/i})).toBeNull()}},Dr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await dr(()=>q(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()),await J.click(await t.findByRole(`button`,{name:`End session`})),await t.findByRole(`button`,{name:/(Re)?open session/i}),q(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()}},Or={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await J.click(await t.findByRole(`button`,{name:`Start over`})),await t.findByRole(`button`,{name:`Submit brief`}),await dr(()=>q(t.queryByText(`Checkout keeps the cart across expired sessions`)).toBeNull()),q(t.queryByRole(`button`,{name:`Start over`})).toBeNull()}},kr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByText(/Claude starts planning when you submit the brief/),await t.findByRole(`button`,{name:`Submit brief`})}},Ar={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`brief`})},state:e=>{let t=e.flows[$];Object.assign(t,{plan:null,planSeen:null,mode:null,doc:null,seen:null,accepted:!1}),t.brief=`${t.briefSubmitted??``}\n## Also\n\nShow a notice when the cart was restored, so people know why it's there.\n`}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Changed since you submitted it.`),await t.findByRole(`button`,{name:`Submit brief`}),(await t.findByText(/Show a notice when the cart was restored/)).scrollIntoView({block:`center`})}},jr={parameters:X({storage:{"docket.docket":`api`,"docket.views":JSON.stringify({"api-000000000058":`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await t.findByText(/is waiting for you/),await t.findByText(`Plan: rate-limit the public search endpoint`),await t.findByRole(`button`,{name:`Yes, auto-accept edits`})}},Mr={parameters:jr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await J.click(await t.findByRole(`button`,{name:`Reply`})),await J.type(await t.findByPlaceholderText(`Reply…`),`Keep partner limits for a follow-up.`),await J.click(await t.findByRole(`button`,{name:`Add`})),await t.findByText(`No, keep planning sends them`),await J.click(await t.findByRole(`button`,{name:`Other ways to approve the plan`})),await t.findByRole(`menuitem`,{name:/Yes, manually approve edits/}),await t.findByRole(`menuitem`,{name:/No, keep planning/})}},Nr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/You approved the plan: Claude builds it and auto-accepts edits/)}},Pr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await t.findByText(/Claude is building the plan/)}},Fr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===$?{...e,status:`idle`}:e),e.flows[$].docEdited=!0}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/review what it built/),await J.click(await t.findByRole(`button`,{name:`Other ways to finish the review`})),await t.findByRole(`menuitem`,{name:/No, keep building/})}},Ir={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`History`})),await J.click(await t.findByText(`Started the build notes`)),await t.findByRole(`button`,{name:`Restore this version`})}},Lr={parameters:jr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await J.click(await t.findByRole(`button`,{name:`History`})),await J.click(await t.findByText(`Edited the plan`)),await t.findByRole(`button`,{name:`Restore this version`})}},Rr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`));let n=(await t.findByText(/I've gone with 7 days/)).closest(`.thread`);await J.click(Y(n).getByRole(`button`,{name:`Reply`})),await J.type(Y(n).getByPlaceholderText(`Reply…`),`14 days: people come back after a fortnight.`),await J.click(Y(n).getByRole(`button`,{name:`Add`})),await t.findByText(`2 unsent comments`)}},zr={parameters:X({storage:{...Z,"docket.files":`1`,"docket.openTabs":JSON.stringify([`settings`]),"docket.activeTab":`settings`},transcripts:{"agent:dk-orchestrator":[E(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`agents`)),await J.click(await t.findByText(`plan`)),await J.click(await t.findByText(`AGENTS.md`));let n=e=>t.findByText((t,n)=>!!n?.classList.contains(`cm-line`)&&e.test(n.textContent??``));await n(/^description: Researches the item for its worker/),await n(/^disallowedTools: Edit, Write, NotebookEdit$/),await t.findByText(`settings.json`)}},Br={parameters:X({storage:Z,state:e=>{Object.assign(e.tools.find(e=>e.name===`hc`),{path:null,version:null,problem:`Not found on PATH`})},transcripts:{"agent:dk-orchestrator":[E(Q),b()]}}),play:async({canvasElement:e})=>{await Y(e).findByRole(`alert`),await K()}},Vr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),ce(`Write a source plugin for Linear issues assigned to me, and turn it on.`),x(`Write`,`~/.docket/source-plugins/linear/plugin.py`),S(`Wrote 64 lines`),T("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets `LINEAR_API_KEY`."),ve(`docket - enable_plugin`,`source "linear", LINEAR_API_KEY`)]}}),play:async({canvasElement:e})=>{await J.click(await Y(e).findByText(`⚙ Settings`)),await K()}},Hr={parameters:X({storage:{...Z,"docket.openTabs":JSON.stringify([`docket:web-app`,`source:web-app:web-app`]),"docket.activeTab":`source:web-app:web-app`}})},Ur={parameters:X({storage:{...Z,"docket.openTabs":JSON.stringify([`docket:web-app`,`workspace:design-system`]),"docket.activeTab":`workspace:design-system`}})},Wr={parameters:X({state:e=>{e.items=[],e.dockets=[],e.sources=[]},transcripts:{"agent:dk-orchestrator":[E(Q),ce(`Make a docket for the web app.`),x(`docket - create_docket`,`name: "web-app"`,e=>{e.dockets.push({name:`web-app`}),h(`dockets-changed`)}),S(`Made docket "web-app"`),T("Docket `web-app` is ready. Want me to add a source, such as the repo's GitHub PRs?"),b()]}}),play:async()=>K()},Gr={parameters:X({state:e=>{e.update={state:`available`,commit:`9f1c2ab`,count:7,titles:[`Show why a session needs you, and Answer the one that's waiting`,`Plan in Claude's plan mode`,`Track an item as Brief, Plan, Review`,`Show the worker plan as a graph`,`Make the worker plan data`]}},storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),b()]}})},Kr={...Gr,play:async({canvasElement:e})=>{let t=await Y(e).findByRole(`status`,{name:`Update available`});await J.click(Y(t).getByRole(`button`,{name:`Update`})),await Y(e).findByRole(`status`,{name:`Updating Docket`})}},qr={...Gr,play:async({canvasElement:e})=>{await J.click(await Y(e).findByRole(`button`,{name:`Later`})),await Y(e).findByRole(`button`,{name:`Update`})}},Jr={parameters:X({state:e=>{e.update={state:`failed`,commit:`9f1c2ab`,message:"==> Building the app\nerror[E0425]: cannot find value `stor` in this scope\n  --> src/app.rs:228:5\nerror: could not compile `docket` (lib) due to 1 previous error",log:`/Users/me/Library/Application Support/dev.docket.app/update.log`}},storage:Z,transcripts:{"agent:dk-orchestrator":[E(Q),b()]}})},Yr=`DocketOverview.OrchestratorTriageBefore.OrchestratorTriageAfter.DeleteSourceApproval.ItemSession.ItemSessionDialog.ItemAnswer.ItemOldSession.ItemOldSessionType.OrchestratorOnItem.ItemNoSession.ItemEndingSession.ItemEndSession.ItemStartOver.ItemNotStarted.ItemBriefChanged.ItemPlan.ItemPlanApprovals.ItemPlanRunning.ItemDoc.ItemReview.ItemDocHistory.ItemPlanHistory.ItemFlowThreads.AgentFiles.SetupNeeded.Settings.SourcePage.WorkspaceError.Empty.UpdateAvailable.Updating.UpdateFolded.UpdateFailed`.split(`.`),mr.parameters={...mr.parameters,docs:{...mr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...mr.parameters?.docs?.source},description:{story:`A docket with nothing playing yet: the orchestrator, the app-wide chat, has just started.`,...mr.parameters?.docs?.description}}},gr.parameters={...gr.parameters,docs:{...gr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...gr.parameters?.docs?.source},description:{story:`Before: the orchestrator is asked to triage the docket shown.`,...gr.parameters?.docs?.description}}},_r.parameters={..._r.parameters,docs:{..._r.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: triage
  }),
  play: async ({
    canvasElement
  }) => {
    await transcriptsDone();
    const c = within(canvasElement);
    // The closed issue leaves the queue; the two PRs move to Todo.
    await waitFor(() => expect(c.queryByText("README: local setup is out of date")).toBeNull());
  }
}`,..._r.parameters?.docs?.source},description:{story:`After: it asked what's shown, tagged the PRs and closed the issue through Docket's MCP server; the
queue followed.`,..._r.parameters?.docs?.description}}},vr.parameters={...vr.parameters,docs:{...vr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("We don't review design-system PRs here any more. Remove that source."), toolCall("docket - list_sources", 'docket: "web-app"'), result("web-app (github, every 5m)\\ndesign-reviews (github, paused)"), approval("docket - delete_source", 'docket: "web-app", name: "design-reviews"')]
    }
  }),
  play: async () => transcriptsDone()
}`,...vr.parameters?.docs?.source},description:{story:"The orchestrator asks before removing a source (`delete_source` needs approval).",...vr.parameters?.docs?.description}}},yr.parameters={...yr.parameters,docs:{...yr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1"
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`chat:\${slug}\`]: [welcome(\`~/.docket/workspaces/web-app/checkout/worktrees/\${slug}\`), you("Review this PR. Anything missing before it merges?"), toolCall("Read", "src/cart.ts"), result("Read 4 lines"), say("The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes."), toolCall("docket - tag_item", 'tags: {"needs": "test"}', st => {
          addTags(st, slug, {
            needs: "test"
          });
          changed();
        }), result("Tagged this item needs=test"), say("I tagged the item \`needs=test\`. Want me to write the test in the worktree?"), prompt()],
        [\`shell:\${slug}\`]: [shell(\`web-app/worktrees/\${slug.slice(-6)}\`, "git log --oneline -3", "a1f3c9e Restore the cart after re-login\\n7be21d0 Save the cart per user\\n5c0d4aa Merge main"), shell(\`web-app/worktrees/\${slug.slice(-6)}\`)]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await waitFor(() => expect(canvasElement.querySelector("section.chat .term:not(.watch)")).not.toBeNull());
    await userEvent.click(await c.findByRole("button", {
      name: /Sessions/
    }));
    expect(await c.findByRole("button", {
      name: /Worker/
    })).toBeTruthy();
    await transcriptsDone();
    await c.findByText("needs=test");
  }
}`,...yr.parameters?.docs?.source},description:{story:`Selecting an item shows its worker in the Claude panel, a chat about the item (here tagging its
own item); the breadcrumb goes back to Docket. Sessions in the panel header lists the item's sessions.`,...yr.parameters?.docs?.description}}},br.parameters={...br.parameters,docs:{...br.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    },
    state: s => {
      s.agents = s.agents.map(a => a.slug === CHECKOUT && !a.task ? {
        ...a,
        status: "blocked",
        kind: "permission",
        msg: "Bash(npm test -- cart)"
      } : a);
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`chat:\${slug}\`]: [welcome(\`~/.docket/workspaces/web-app/checkout/worktrees/\${slug}\`), toolCall("Edit", "src/cart.ts"), result("Updated src/cart.ts with 6 additions"), say("Run the cart tests"), approval("Bash", "npm test -- cart")]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Needs you");
    await c.findByText("No, keep building sends them once Claude stops");
    expect(c.queryByRole("button", {
      name: /^Submit/
    })).toBeNull();
    // The panel already shows the waiting session, so there's nothing for Answer to bring up.
    expect(c.queryByRole("button", {
      name: "Answer"
    })).toBeNull();
    await transcriptsDone();
  }
}`,...br.parameters?.docs?.source},description:{story:`Claude, building, waits on a tool-use dialog in the item's own session: the header says why, and
the panel shows the session, ready to answer. A comment you added meanwhile stays queued:
"No, keep building" sends it once Claude stops.`,...br.parameters?.docs?.description}}},xr.parameters={...xr.parameters,docs:{...xr.parameters?.docs,source:{originalSource:`{
  parameters: ItemSessionDialog.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    expect(canvasElement.querySelector(".needs-you")?.textContent).toContain("npm test");
    await userEvent.click(await c.findByRole("button", {
      name: "Docket chat"
    }));
    await userEvent.click(await c.findByRole("button", {
      name: "Answer"
    }));
    await waitFor(() => expect(c.queryByRole("button", {
      name: "Answer"
    })).toBeNull());
    await transcriptsDone();
  }
}`,...xr.parameters?.docs?.source},description:{story:`The same session while you're in the Docket chat: the item's row says "needs you" and why, and
the item's Answer brings its session back to the panel, to answer the dialog.`,...xr.parameters?.docs?.description}}},Sr.parameters={...Sr.parameters,docs:{...Sr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    state: s => {
      const slug = slugOf(s, "Checkout");
      s.agents.push({
        agent: \`dk-\${slug}-build\`,
        slug,
        task: "build",
        status: "blocked",
        kind: "permission",
        msg: "Bash(gh api repos/acme/web-app/issues/412/timeline)"
      });
    },
    grids: s => ({
      [\`agent:dk-\${slugOf(s, "Checkout")}-build\`]: {
        cols: 200,
        rows: 120
      }
    }),
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`agent:dk-\${slug}-build\`]: [welcome(\`~/.docket/workspaces/web-app/checkout/worktrees/\${slug}\`), toolCall("Read", "src/cart.ts"), result(Array.from({
          length: 90
        }, (_, i) => \`\${String(i + 1).padStart(3)}  // cart.ts line \${i + 1}\`).join("\\n")), say("Look for existing PRs on the issue"), approval("Bash", "gh api repos/acme/web-app/issues/412/timeline")]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: /Sessions/
    }));
    await userEvent.click(await c.findByRole("button", {
      name: /build/
    }));
    await c.findByRole("button", {
      name: "build"
    });
    await transcriptsDone();
    const view = () => canvasElement.querySelector("section.chat .term.watch") as HTMLElement;
    await waitFor(() => expect(view().scrollTop).toBeGreaterThan(0));
  }
}`,...Sr.parameters?.docs?.source},description:{story:"A session from before an item had one session (`-plan`, `-build`), still listed under the item's\nSessions until you end the item. Picked, the panel shows it read-only (Docket › item › build). Its\ngrid is much taller than the panel (a big terminal drove it last); the view follows Claude's\ncursor, so the question shows.",...Sr.parameters?.docs?.description}}},Cr.parameters={...Cr.parameters,docs:{...Cr.parameters?.docs,source:{originalSource:`{
  parameters: ItemOldSession.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: /Sessions/
    }));
    await userEvent.click(await c.findByRole("button", {
      name: /build/
    }));
    await userEvent.click(await c.findByRole("button", {
      name: "Type"
    }));
    await c.findByRole("button", {
      name: "Watch"
    });
    await waitFor(() => expect(canvasElement.querySelector("section.chat .term:not(.watch)")).not.toBeNull());
    await transcriptsDone();
  }
}`,...Cr.parameters?.docs?.source},description:{story:`The same old session typed into, to answer its dialog: Type swaps herdr-core's read-only observer
for the terminal. Watch switches back.`,...Cr.parameters?.docs?.description}}},wr.parameters={...wr.parameters,docs:{...wr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), you("Where is this one at? Ask it to add a test for the expired-token path."), toolCall("docket - get_focus"), result(\`docket: "web-app", item: "\${slug}" (Checkout: keep the cart when the session expires, in progress)\`), toolCall("docket - message_item", \`docket: "web-app", slug: "\${slug}", text: "Add a test for the expired-token path."\`), result(\`sent: "\${slug}"\`), say("It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it."), prompt()]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: "Docket chat"
    }));
    await transcriptsDone();
  }
}`,...wr.parameters?.docs?.source},description:{story:`On an item, Docket in the breadcrumb goes back to the orchestrator, which knows which item "this"
is and passes the item's worker a message.`,...wr.parameters?.docs?.description}}},Tr.parameters={...Tr.parameters,docs:{...Tr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await userEvent.click(await c.findByRole("button", {
      name: /Sessions/
    }));
    await c.findByRole("button", {
      name: "Open session"
    });
    await c.findByRole("button", {
      name: "Open the session in the Claude panel"
    });
    await c.findByRole("button", {
      name: "Submit brief"
    });
  }
}`,...Tr.parameters?.docs?.source},description:{story:`An item not started yet, its Sessions menu open: no sessions yet. Submit the brief in the tab, or
open the worker in the panel first.`,...Tr.parameters?.docs?.description}}},Er.parameters={...Er.parameters,docs:{...Er.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => void (s.endPending = true),
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: "End session"
    }));
    await c.findByText("Ending the item's session…");
    expect(c.queryByRole("button", {
      name: /(re)?open session|end session|start over/i
    })).toBeNull();
  }
}`,...Er.parameters?.docs?.source},description:{story:`While a session is ending (deleting its folders takes a while), the panel says so and offers
nothing for it: no Open, End session or Start over.`,...Er.parameters?.docs?.description}}},Dr.parameters={...Dr.parameters,docs:{...Dr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await waitFor(() => expect(c.queryByRole("button", {
      name: "Submit brief"
    })).toBeNull());
    await userEvent.click(await c.findByRole("button", {
      name: "End session"
    }));
    await c.findByRole("button", {
      name: /(Re)?open session/i
    });
    expect(c.queryByRole("button", {
      name: "Submit brief"
    })).toBeNull();
  }
}`,...Dr.parameters?.docs?.source},description:{story:`Ending a started item's session keeps the item where it was: no Submit brief again, and Open
session picks it up.`,...Dr.parameters?.docs?.description}}},Or.parameters={...Or.parameters,docs:{...Or.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
    await userEvent.click(await c.findByRole("button", {
      name: "Start over"
    }));
    await c.findByRole("button", {
      name: "Submit brief"
    });
    await waitFor(() => expect(c.queryByText("Checkout keeps the cart across expired sessions")).toBeNull());
    expect(c.queryByRole("button", {
      name: "Start over"
    })).toBeNull();
  }
}`,...Or.parameters?.docs?.source},description:{story:`Start over: the worker's doc, notes and threads go after the confirm, and the brief, with Submit
brief, comes back.`,...Or.parameters?.docs?.description}}},kr.parameters={...kr.parameters,docs:{...kr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByText(/Claude starts planning when you submit the brief/);
    await c.findByRole("button", {
      name: "Submit brief"
    });
  }
}`,...kr.parameters?.docs?.source},description:{story:`The item tab before any work: the brief, started from the PR's description, with Edit and
Submit brief, which starts the item's worker.`,...kr.parameters?.docs?.description}}},Ar.parameters={...Ar.parameters,docs:{...Ar.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "brief"
      })
    },
    state: s => {
      const f = s.flows[CHECKOUT];
      // No plan yet: Claude is still planning from the brief.
      Object.assign(f, {
        plan: null,
        planSeen: null,
        mode: null,
        doc: null,
        seen: null,
        accepted: false
      });
      f.brief = \`\${f.briefSubmitted ?? ""}\\n## Also\\n\\nShow a notice when the cart was restored, so people know why it's there.\\n\`;
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Changed since you submitted it.");
    await c.findByRole("button", {
      name: "Submit brief"
    });
    (await c.findByText(/Show a notice when the cart was restored/)).scrollIntoView({
      block: "center"
    });
  }
}`,...Ar.parameters?.docs?.source},description:{story:`The brief of an item Claude is still planning, edited since it was submitted: the change is
marked, and Submit brief sends the session only that. Once there's a plan, the brief is read-only.`,...Ar.parameters?.docs?.description}}},jr.parameters={...jr.parameters,docs:{...jr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      "docket.docket": "api",
      "docket.views": JSON.stringify({
        "api-000000000058": "plan"
      }),
      "docket.layout": JSON.stringify({
        chat: 260
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await c.findByText(/is waiting for you/);
    await c.findByText("Plan: rate-limit the public search endpoint");
    await c.findByRole("button", {
      name: "Yes, auto-accept edits"
    });
  }
}`,...jr.parameters?.docs?.source},description:{story:`The plan, waiting for you: what Claude presented in plan mode, with its new line marked and your
thread on it. The main button, "Yes, auto-accept edits", approves it with Claude's first choice; Review stays locked until you do.`,...jr.parameters?.docs?.description}}},Mr.parameters={...Mr.parameters,docs:{...Mr.parameters?.docs,source:{originalSource:`{
  parameters: ItemPlan.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await userEvent.click(await c.findByRole("button", {
      name: "Reply"
    }));
    await userEvent.type(await c.findByPlaceholderText("Reply…"), "Keep partner limits for a follow-up.");
    await userEvent.click(await c.findByRole("button", {
      name: "Add"
    }));
    await c.findByText("No, keep planning sends them");
    await userEvent.click(await c.findByRole("button", {
      name: "Other ways to approve the plan"
    }));
    await c.findByRole("menuitem", {
      name: /Yes, manually approve edits/
    });
    await c.findByRole("menuitem", {
      name: /No, keep planning/
    });
  }
}`,...Mr.parameters?.docs?.source},description:{story:`The approve button's other choices: Claude Code's own plan approval options, in its words. With
an unsent reply on the plan, "No, keep planning" sends it, in place of the comments' Submit.`,...Mr.parameters?.docs?.description}}},Nr.parameters={...Nr.parameters,docs:{...Nr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "plan"
      }),
      "docket.layout": JSON.stringify({
        chat: 260
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText(/You approved the plan: Claude builds it and auto-accepts edits/);
  }
}`,...Nr.parameters?.docs?.source},description:{story:`An approved plan: Claude builds it in the mode you chose, and Review is open.`,...Nr.parameters?.docs?.description}}},Pr.parameters={...Pr.parameters,docs:{...Pr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
    await c.findByText(/Claude is building the plan/);
  }
}`,...Pr.parameters?.docs?.source},description:{story:`Building: Plan is done and Review is current, "Building" while Claude works. The item doc shows
what was built so far, new since you looked, and a question waiting.`,...Pr.parameters?.docs?.description}}},Fr.parameters={...Fr.parameters,docs:{...Fr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    },
    state: s => {
      s.agents = s.agents.map(a => a.slug === CHECKOUT ? {
        ...a,
        status: "idle"
      } : a);
      s.flows[CHECKOUT].docEdited = true;
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText(/review what it built/);
    await userEvent.click(await c.findByRole("button", {
      name: "Other ways to finish the review"
    }));
    await c.findByRole("menuitem", {
      name: /No, keep building/
    });
  }
}`,...Fr.parameters?.docs?.source},description:{story:`Claude stopped building: what it built waits for you. Accept it, or comment on it or edit it and
keep building; "No, keep building" sends your edits and comments.`,...Fr.parameters?.docs?.description}}},Ir.parameters={...Ir.parameters,docs:{...Ir.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: "History"
    }));
    await userEvent.click(await c.findByText("Started the build notes"));
    await c.findByRole("button", {
      name: "Restore this version"
    });
  }
}`,...Ir.parameters?.docs?.source},description:{story:`The item doc's history, from History on the Review step: every version with who made it; an older
one shown against the current doc, ready to restore as a new version.`,...Ir.parameters?.docs?.description}}},Lr.parameters={...Lr.parameters,docs:{...Lr.parameters?.docs,source:{originalSource:`{
  parameters: ItemPlan.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await userEvent.click(await c.findByRole("button", {
      name: "History"
    }));
    await userEvent.click(await c.findByText("Edited the plan"));
    await c.findByRole("button", {
      name: "Restore this version"
    });
  }
}`,...Lr.parameters?.docs?.source},description:{story:`The plan doc has its own history: each version Claude wrote or you edited, shown against the
current plan, ready to restore.`,...Lr.parameters?.docs?.description}}},Rr.parameters={...Rr.parameters,docs:{...Rr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    const question = (await c.findByText(/I've gone with 7 days/)).closest(".thread") as HTMLElement;
    await userEvent.click(within(question).getByRole("button", {
      name: "Reply"
    }));
    await userEvent.type(within(question).getByPlaceholderText("Reply…"), "14 days: people come back after a fortnight.");
    await userEvent.click(within(question).getByRole("button", {
      name: "Add"
    }));
    await c.findByText("2 unsent comments");
  }
}`,...Rr.parameters?.docs?.source},description:{story:`Threads beside the item doc in every state; replying to Claude's question queues it until "No,
keep building" sends it, once Claude stops.`,...Rr.parameters?.docs?.description}}},zr.parameters={...zr.parameters,docs:{...zr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1",
      "docket.openTabs": JSON.stringify(["settings"]),
      "docket.activeTab": "settings"
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("agents"));
    await userEvent.click(await c.findByText("plan"));
    await userEvent.click(await c.findByText("AGENTS.md"));
    // CodeMirror renders only the lines in view and splits each line into highlight spans, so match
    // whole lines near the top: the prompt body is out of view.
    const line = (re: RegExp) => c.findByText((_, el) => !!el?.classList.contains("cm-line") && re.test(el.textContent ?? ""));
    await line(/^description: Researches the item for its worker/);
    await line(/^disallowedTools: Edit, Write, NotebookEdit$/);
    await c.findByText("settings.json");
  }
}`,...zr.parameters?.docs?.source},description:{story:`An agent, open from the file tree to edit: a Claude Code subagent file, with Claude settings beside it.`,...zr.parameters?.docs?.description}}},Br.parameters={...Br.parameters,docs:{...Br.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    state: s => {
      Object.assign(s.tools.find(t => t.name === "hc")!, {
        path: null,
        version: null,
        problem: "Not found on PATH"
      });
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    await within(canvasElement).findByRole("alert");
    await transcriptsDone();
  }
}`,...Br.parameters?.docs?.source},description:{story:`hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings.`,...Br.parameters?.docs?.description}}},Vr.parameters={...Vr.parameters,docs:{...Vr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Write a source plugin for Linear issues assigned to me, and turn it on."), toolCall("Write", "~/.docket/source-plugins/linear/plugin.py"), result("Wrote 64 lines"), say("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets \`LINEAR_API_KEY\`."), approval("docket - enable_plugin", 'source "linear", LINEAR_API_KEY')]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    await userEvent.click(await within(canvasElement).findByText("⚙ Settings"));
    await transcriptsDone();
  }
}`,...Vr.parameters?.docs?.source},description:{story:`Settings, with the orchestrator still in the panel: it wrote a plugin and asks before enabling it.`,...Vr.parameters?.docs?.description}}},Hr.parameters={...Hr.parameters,docs:{...Hr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "source:web-app:web-app"]),
      "docket.activeTab": "source:web-app:web-app"
    }
  })
}`,...Hr.parameters?.docs?.source},description:{story:`A source's page, with its sync status.`,...Hr.parameters?.docs?.description}}},Ur.parameters={...Ur.parameters,docs:{...Ur.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "workspace:design-system"]),
      "docket.activeTab": "workspace:design-system"
    }
  })
}`,...Ur.parameters?.docs?.source},description:{story:`A workspace that failed to set up, with its error and Retry.`,...Ur.parameters?.docs?.description}}},Wr.parameters={...Wr.parameters,docs:{...Wr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.items = [];
      s.dockets = [];
      s.sources = [];
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Make a docket for the web app."), toolCall("docket - create_docket", 'name: "web-app"', st => {
        st.dockets.push({
          name: "web-app"
        });
        void emit("dockets-changed");
      }), result('Made docket "web-app"'), say("Docket \`web-app\` is ready. Want me to add a source, such as the repo's GitHub PRs?"), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...Wr.parameters?.docs?.source},description:{story:`No dockets yet: the first-run state. The orchestrator is already there to make the first one.`,...Wr.parameters?.docs?.description}}},Gr.parameters={...Gr.parameters,docs:{...Gr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.update = {
        state: "available",
        commit: "9f1c2ab",
        count: 7,
        titles: ["Show why a session needs you, and Answer the one that's waiting", "Plan in Claude's plan mode", "Track an item as Brief, Plan, Review", "Show the worker plan as a graph", "Make the worker plan data"]
      };
    },
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...Gr.parameters?.docs?.source},description:{story:"Something landed on `main`: the popup that offers it.",...Gr.parameters?.docs?.description}}},Kr.parameters={...Kr.parameters,docs:{...Kr.parameters?.docs,source:{originalSource:`{
  ...UpdateAvailable,
  play: async ({
    canvasElement
  }) => {
    const popup = await within(canvasElement).findByRole("status", {
      name: "Update available"
    });
    await userEvent.click(within(popup).getByRole("button", {
      name: "Update"
    }));
    await within(canvasElement).findByRole("status", {
      name: "Updating Docket"
    });
  }
}`,...Kr.parameters?.docs?.source},description:{story:`The update is building, after a click on Update.`,...Kr.parameters?.docs?.description}}},qr.parameters={...qr.parameters,docs:{...qr.parameters?.docs,source:{originalSource:`{
  ...UpdateAvailable,
  play: async ({
    canvasElement
  }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", {
      name: "Later"
    }));
    await within(canvasElement).findByRole("button", {
      name: "Update"
    });
  }
}`,...qr.parameters?.docs?.source},description:{story:`Later folds the popup into a button in the bottom bar.`,...qr.parameters?.docs?.description}}},Jr.parameters={...Jr.parameters,docs:{...Jr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.update = {
        state: "failed",
        commit: "9f1c2ab",
        message: "==> Building the app\\nerror[E0425]: cannot find value \`stor\` in this scope\\n  --> src/app.rs:228:5\\nerror: could not compile \`docket\` (lib) due to 1 previous error",
        log: "/Users/me/Library/Application Support/dev.docket.app/update.log"
      };
    },
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...Jr.parameters?.docs?.source},description:{story:`The new commit didn't build; the app you had keeps running.`,...Jr.parameters?.docs?.description}}}})))()}Xr();export{zr as AgentFiles,vr as DeleteSourceApproval,mr as DocketOverview,Wr as Empty,xr as ItemAnswer,Ar as ItemBriefChanged,Pr as ItemDoc,Ir as ItemDocHistory,Dr as ItemEndSession,Er as ItemEndingSession,Rr as ItemFlowThreads,Tr as ItemNoSession,kr as ItemNotStarted,Sr as ItemOldSession,Cr as ItemOldSessionType,jr as ItemPlan,Mr as ItemPlanApprovals,Lr as ItemPlanHistory,Nr as ItemPlanRunning,Fr as ItemReview,yr as ItemSession,br as ItemSessionDialog,Or as ItemStartOver,wr as OrchestratorOnItem,_r as OrchestratorTriageAfter,gr as OrchestratorTriageBefore,Vr as Settings,Br as SetupNeeded,Hr as SourcePage,Gr as UpdateAvailable,Jr as UpdateFailed,qr as UpdateFolded,Kr as Updating,Ur as WorkspaceError,Yr as __namedExportsOrder,fr as default};