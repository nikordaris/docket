import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{A as t,B as n,C as r,D as i,E as a,F as o,G as s,I as c,J as l,K as u,L as d,Lt as f,O as p,P as ee,Q as m,R as h,S as g,T as te,U as ne,V as _,W as v,X as y,Y as b,Z as re,_ as ie,a as x,at as ae,b as oe,c as se,d as S,et as C,f as ce,g as le,h as ue,i as de,it as fe,j as pe,k as me,l as w,m as he,n as ge,nt as _e,o as T,p as ve,q as E,r as D,rt as ye,s as O,tt as be,u as k,v as xe,w as Se,x as Ce,y as we,z as Te}from"./iframe--T7eWaK9.js";import{a as Ee,c as De,d as Oe,f as ke,i as Ae,l as je,m as Me,n as Ne,o as Pe,p as Fe,r as Ie,s as Le,u as Re}from"./Viewer-DKbz2T5J.js";import{t as A}from"./jsx-runtime-DclU3Yl9.js";import{_ as ze,a as Be,c as Ve,d as He,f as Ue,g as We,h as Ge,i as Ke,l as qe,m as Je,n as Ye,o as Xe,p as Ze,r as Qe,s as $e,t as et,u as tt}from"./Queue-DPluliDV.js";import{_ as nt,a as j,c as rt,d as it,f as at,g as ot,h as st,i as ct,l as lt,m as ut,n as dt,o as ft,p as pt,r as mt,s as ht,t as gt,u as _t,v as vt,y as yt}from"./Settings-DXQx7wv4.js";function bt(e){let[t,...n]=e.split(`:`),r=n.join(`:`);if(t===`item`)return{page:{kind:`item`},slug:r,docket:null};if(t===`docket`)return{page:{kind:`home`},slug:null,docket:r||null};if(t===`source`){let[e,...t]=n;return{page:{kind:`source`,docket:e,name:t.join(`:`)||null},slug:null,docket:e}}return t===`workspace`?{page:{kind:`workspace`,name:n[n.length-1]},slug:null,docket:null}:e===`settings`?{page:{kind:`settings`},slug:null,docket:null}:e===`new-docket`?{page:{kind:`new-docket`},slug:null,docket:null}:{page:{kind:`home`},slug:null,docket:null}}function xt(e,t=null){return e.kind===`settings`?Ot:e.kind===`new-docket`?kt:e.kind===`source`?`source:${e.docket}:${e.name??``}`:e.kind===`workspace`?`workspace:${e.name}`:Dt(t??``)}function St(e,t,r,i={sources:[],workspaces:[]}){let{page:a,slug:o,docket:s}=bt(e);return o===null?a.kind===`settings`?`Settings`:a.kind===`new-docket`?`New docket`:a.kind===`source`?a.name?`Source · ${d(i.sources,a.docket,a.name)}`:`New source`:a.kind===`workspace`?`Workspace · ${n(i.workspaces,a.name)}`:s===r?`No docket`:s??`All dockets`:t.find(e=>e.slug===o)?.title??o}function Ct(e,t){return e.includes(t)?e:[...e,t]}function wt(e,t){let n=e.indexOf(t),r=e.filter(e=>e!==t);return{open:r,next:r[Math.min(Math.max(n,0),r.length-1)]??``}}function Tt(e){let t=e.tags.url??``,n=``;try{n=t?new URL(t).hostname:``}catch{n=``}return`${/(^|\.)github\.com$/.test(n)?`GH`:/(^|\.)gitlab\.com$/.test(n)?`GL`:/(^|\.)linear\.app$/.test(n)?`LIN`:/atlassian\.net$/.test(n)?`JIRA`:e.source.slice(0,2).toUpperCase()}:${e.id.match(/#\d+$/)?.[0]??e.id}`}var Et,Dt,Ot,kt;function At(){return(At=e((()=>{c(),Et=e=>`item:${e}`,Dt=e=>`docket:${e}`,Ot=`settings`,kt=`new-docket`})))()}function jt(e,t){let n=e===``?[]:e.split(`
`),r=t.split(`
`),i=0;for(;i<n.length&&i<r.length&&n[i]===r[i];)i++;let a=n.length,o=r.length;for(;a>i&&o>i&&n[a-1]===r[o-1];)a--,o--;let s=new Set,c=a-i,l=o-i;if(l===0)return s;if(c===0||c*l>Mt){for(let e=i;e<o;e++)s.add(e);return s}let u=Array.from({length:c+1},()=>new Uint32Array(l+1));for(let e=c-1;e>=0;e--)for(let t=l-1;t>=0;t--)u[e][t]=n[i+e]===r[i+t]?u[e+1][t+1]+1:Math.max(u[e+1][t],u[e][t+1]);let d=0,f=0;for(;f<l;)d<c&&n[i+d]===r[i+f]?(d++,f++):d<c&&u[d+1][f]>=u[d][f+1]?d++:(s.add(i+f),f++);return s}var Mt;function Nt(){return(Nt=e((()=>{Mt=4e6})))()}function Pt(e){let{slug:n,flow:r}=e,i=r.brief??``,a=(0,Ft.useRef)(null),[o,s]=(0,Ft.useState)(null),[c,l]=(0,Ft.useState)(!1),[u,d]=(0,Ft.useState)(null),f=(0,Ft.useMemo)(()=>Oe(i),[i]),p=(0,Ft.useMemo)(()=>r.briefSubmitted===null?new Set:jt(r.briefSubmitted,i),[r.briefSubmitted,i]);(0,Ft.useLayoutEffect)(()=>{if(a.current)for(let e of Array.from(a.current.querySelectorAll(`[data-line]`))){let t=Number(e.dataset.line),n=Number(e.dataset.lineEnd),r=!1;for(let e=t;e<n;e++)p.has(e)&&(r=!0);e.classList.toggle(`changed`,r)}},[f,p,o===null]);let ee=async t=>{l(!0),d(null);try{await t(),s(null),e.onChanged()}catch(e){d(String(e))}finally{l(!1)}},h=()=>o===null?Promise.resolve():ee(()=>m.saveBrief(n,o)),g=()=>ee(()=>m.submitBrief(n,o??i).then(()=>e.onSubmitted?.())),te=t(r,`brief`),ne=xe(r),_=o===null?ie(r)||!ne:o!==r.briefSubmitted,v=te?`Claude planned from this brief. It's read-only now: Start over to change it.`:ne?ie(r)?`Changed since you submitted it.`:`Submitted to Claude.`:`Not submitted: Claude starts planning when you submit the brief.`,y=o===null?null:{path:`brief.md`,label:`brief.md`,content:o,saved:i,readOnly:!1,diskChanged:null,problem:null};return(0,M.jsxs)(`div`,{className:`doc-pane brief-pane`,children:[(0,M.jsxs)(`div`,{className:`doc-tools`,children:[(0,M.jsx)(`span`,{className:`muted`,children:v}),u&&(0,M.jsx)(`span`,{className:`error`,children:u}),te?null:o===null?(0,M.jsx)(`button`,{onClick:()=>s(i),title:`Edit the brief's Markdown; saving makes a new version`,children:`Edit`}):(0,M.jsxs)(M.Fragment,{children:[(0,M.jsx)(`button`,{onClick:h,disabled:c||o===i,children:`Save`}),(0,M.jsx)(`button`,{onClick:()=>s(null),disabled:c,children:`Cancel`})]}),!te&&(0,M.jsx)(`button`,{className:`primary`,onClick:g,disabled:c||!_||!(o??i).trim(),title:ne?`Send Claude what changed in the brief since you last submitted it`:`Start the item's Claude session with this brief: it plans the work in plan mode for you to approve`,children:c?`Submitting…`:`Submit brief`})]}),y?(0,M.jsx)(Ae,{tab:y,onEdit:s,onSave:h,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):(0,M.jsx)(`div`,{className:`doc`,ref:a,dangerouslySetInnerHTML:{__html:f},onClick:e=>{let t=e.target.closest(`a`);if(!t)return;e.preventDefault();let n=t.getAttribute(`href`);n&&/^(https?:|mailto:)/i.test(n)&&Fe(n)}})]})}var Ft,M;function N(){return(N=e((()=>{ke(),Ft=f(),Re(),Nt(),Ce(),C(),Ee(),M=A(),Pt.__docgenInfo={description:``,methods:[],displayName:`BriefPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was saved or submitted: read the flow again.`},onSubmitted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was submitted: Claude plans next.`}}}})))()}function It(e){for(let t of Array.from(e.querySelectorAll(Bt))){let e=t.parentNode;for(;t.firstChild;)e.insertBefore(t.firstChild,t);e.removeChild(t),e.normalize()}}function Lt(e){let t=[],n=``,r=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);for(let e=r.nextNode();e;e=r.nextNode()){let r=e,i=[],a=r.data;for(let e=0;e<a.length;e++)/\s/.test(a[e])||(i.push(e),n+=a[e]);t.push({node:r,chars:i})}return{nodes:t,flat:n}}function Rt(e,t,n,r){let i=r.replace(/\s+/g,``);for(let t of Array.from(e.querySelectorAll(`h1,h2,h3,h4,h5,h6`))){if((t.textContent??``).replace(/\s+/g,``)!==i)continue;let e=0;for(let{node:r,chars:i}of n){if(t.contains(r))return e;e+=i.length}}return t.indexOf(i)}function zt(e,t){It(e);let n=new Set;for(let r of t){let{nodes:t,flat:i}=Lt(e),a=r.quote.replace(/\s+/g,``);if(!a){n.add(r.id);continue}let o=r.heading?Math.max(0,Rt(e,i,t,r.heading)):0,s=i.indexOf(a,o);if(s<0&&(s=i.indexOf(a)),s<0){n.add(r.id);continue}let c=s+a.length,l=[],u=0;for(let{node:e,chars:n}of t){let t=Math.max(s,u),r=Math.min(c,u+n.length);t<r&&l.push({node:e,start:n[t-u],stop:n[r-u-1]+1}),u+=n.length}for(let{node:e,start:t,stop:n}of l.reverse()){let i=document.createRange();i.setStart(e,t),i.setEnd(e,n);let a=document.createElement(`mark`);a.className=`anchor`,a.dataset.thread=r.id,i.surroundContents(a)}}return n}var Bt;function Vt(){return(Vt=e((()=>{Bt=`mark.anchor`})))()}function Ht(e){let{slug:t,threads:n}=e,[r,i]=(0,P.useState)(null),a=async e=>{try{return i(null),await e(),!0}catch(e){return i(String(e)),!1}},o=n.filter(e=>!e.resolved),s=n.filter(e=>e.resolved),c=e=>e.messages[e.messages.length-1],l=o.filter(e=>c(e)?.author===`you`&&c(e)?.state!==`queued`),u=l.some(e=>c(e)?.state===`submitted`),d=`item's session`;return(0,F.jsxs)(`aside`,{className:`threads`,"aria-label":`Comments`,children:[e.queued>0&&!e.readOnly&&(0,F.jsxs)(`div`,{className:`submit-bar`,children:[(0,F.jsxs)(`span`,{children:[e.queued,` unsent `,e.queued===1?`comment`:`comments`]}),(0,F.jsx)(`span`,{className:`muted`,children:e.sentBy})]}),l.length>0&&(0,F.jsxs)(`div`,{className:`awaiting`,role:`status`,children:[(0,F.jsx)(`span`,{className:`dot busy pulse`}),(0,F.jsx)(`span`,{children:u?`Sending ${l.length===1?`your comment`:`${l.length} comments`} to the ${d}…`:`The ${d} has ${l.length===1?`your comment`:`${l.length} comments`}; waiting for ${l.length===1?`its reply`:`replies`}.`})]}),r&&(0,F.jsx)(`div`,{className:`error`,children:r}),e.draft&&(0,F.jsx)(Wt,{quote:e.draft.quote,placeholder:`Comment on this passage…`,onCancel:e.onDraftDone,onSend:async n=>{await a(()=>m.addComment(t,{doc:e.doc??`doc.md`,quote:e.draft.quote,heading:e.draft.heading,body:n}))&&e.onDraftDone()}}),!n.length&&!e.draft&&(0,F.jsx)(`p`,{className:`muted threads-empty`,children:e.readOnly?`No comments.`:`Select text in the doc to comment on it.`}),[...o,...s].map(n=>(0,F.jsx)(Ut,{thread:n,missing:e.missing.has(n.id),active:e.active===n.id,onActive:()=>e.onActive(n.id),onDeactivate:()=>e.active===n.id&&e.onActive(null),run:a,slug:t,readOnly:e.readOnly},n.id))]})}function Ut(e){let{thread:t,slug:n,run:r}=e,[i,a]=(0,P.useState)(!1),[o,s]=(0,P.useState)(!t.resolved),{onDeactivate:c}=e;(0,P.useEffect)(()=>{s(!t.resolved),t.resolved&&c()},[t.resolved]);let l=(0,P.useRef)(null);(0,P.useEffect)(()=>{e.active&&l.current?.scrollIntoView?.({block:`nearest`})},[e.active]);let u=t.messages[t.messages.length-1],d=t.kind===`question`?`Accept pick`:u?.author===`claude`?`Accept`:`Resolve`;return t.resolved&&!o?(0,F.jsx)(`div`,{className:`thread resolved`,ref:l,children:(0,F.jsxs)(`button`,{className:`link`,title:`Show the thread and its passage`,onClick:()=>{s(!0),e.onActive()},children:[`✓ Resolved: “`,t.quote.slice(0,60),t.quote.length>60?`…`:``,`”`]})}):(0,F.jsxs)(`div`,{className:`thread ${e.active?`active`:``} ${t.kind}`,ref:l,onClick:e.onActive,"data-thread":t.id,children:[(0,F.jsxs)(`div`,{className:`thread-quote`,children:[t.kind===`question`&&(0,F.jsx)(`span`,{className:`badge warn`,children:`Question`}),e.missing&&(0,F.jsx)(`span`,{className:`badge`,title:`The text this thread was on has been rewritten`,children:`text changed`}),(0,F.jsx)(`blockquote`,{children:t.quote})]}),t.pick&&(0,F.jsxs)(`div`,{className:`pick`,children:[(0,F.jsx)(`strong`,{children:`Claude would pick:`}),` `,t.pick]}),t.messages.map(e=>(0,F.jsxs)(`div`,{className:`msg ${e.author} ${e.state}`,children:[(0,F.jsx)(`span`,{className:`who`,children:e.author===`you`?`You`:`Claude`}),(0,F.jsx)(`span`,{className:`body`,children:e.body}),e.state===`queued`&&(0,F.jsxs)(`span`,{className:`draft-tag`,children:[`unsent`,(0,F.jsx)(`button`,{className:`link`,onClick:()=>r(()=>m.discardComment(n,e.id)),"aria-label":`Discard`,children:`×`})]}),e.state===`submitted`&&(0,F.jsx)(`span`,{className:`draft-tag`,children:`sending…`}),e.state===`delivered`&&e.author===`you`&&e===u&&!t.resolved&&(0,F.jsx)(`span`,{className:`draft-tag`,children:`delivered · waiting for Claude`})]},e.id)),t.readonly||e.readOnly?(0,F.jsx)(`p`,{className:`muted small`,children:e.readOnly?`Read-only.`:`Read-only: this thread was on the plan when it locked.`}):i?(0,F.jsx)(Wt,{placeholder:t.resolved?`Reply to reopen…`:`Reply…`,onCancel:()=>a(!1),onSend:async e=>{await r(()=>m.replyComment(n,t.id,e))&&a(!1)}}):(0,F.jsxs)(`div`,{className:`thread-actions`,children:[_e(t)&&(0,F.jsx)(`button`,{onClick:()=>r(()=>m.resolveThread(n,t.id)),title:t.kind===`question`?`Go with Claude's pick`:`Close this thread`,children:d}),(0,F.jsx)(`button`,{onClick:()=>a(!0),children:t.resolved?`Reopen`:`Reply`}),t.resolved&&(0,F.jsx)(`button`,{className:`link`,onClick:e=>{e.stopPropagation(),s(!1),c()},children:`Collapse`})]})]})}function Wt(e){let[t,n]=(0,P.useState)(``);return(0,F.jsxs)(`div`,{className:`composer`,onClick:e=>e.stopPropagation(),children:[e.quote&&(0,F.jsx)(`blockquote`,{children:e.quote}),(0,F.jsx)(`textarea`,{autoFocus:!0,value:t,placeholder:e.placeholder,onChange:e=>n(e.target.value),onKeyDown:n=>{n.key===`Enter`&&(n.metaKey||n.ctrlKey)&&t.trim()&&e.onSend(t.trim()),n.key===`Escape`&&e.onCancel()}}),(0,F.jsxs)(`div`,{className:`composer-actions`,children:[(0,F.jsx)(`span`,{className:`muted small`,children:`Queued until you submit`}),(0,F.jsx)(`button`,{onClick:e.onCancel,children:`Cancel`}),(0,F.jsx)(`button`,{className:`primary`,disabled:!t.trim(),onClick:()=>e.onSend(t.trim()),children:`Add`})]})]})}var P,F;function Gt(){return(Gt=e((()=>{P=f(),C(),F=A(),Ht.__docgenInfo={description:`A doc's comment threads (the item doc's or the plan's), beside it. Your comments and replies queue, and the step's
decision button sends them (No, keep planning or No, keep building: one way to send), so there's no Submit here.
Claude always replies; only you resolve, and accepting Claude's answer or pick is the same, and tells the session.`,methods:[],displayName:`Threads`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`The doc new threads go on.`},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:``},missing:{required:!0,tsType:{name:`Set`,elements:[{name:`string`}],raw:`Set<string>`},description:`Threads whose quoted text is no longer in the doc.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:`What sends your unsent messages, e.g. "No, keep building sends them".`},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc's threads can't take replies any more (a step you've passed).`},draft:{required:!0,tsType:{name:`union`,raw:`Draft | null`,elements:[{name:`Draft`},{name:`null`}]},description:``},onDraftDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},active:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onActive:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(id: string | null) => void`,signature:{arguments:[{type:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},name:`id`}],return:{name:`void`}}},description:``}}}})))()}function Kt(e){let{slug:t,text:n}=e,r=e.doc??`doc.md`,i=(0,I.useRef)(null),[a,o]=(0,I.useState)(null),[s,c]=(0,I.useState)(null),l=(0,I.useMemo)(()=>Oe(n??``),[n]),[u,d]=(0,I.useState)(e.seen),f=(0,I.useMemo)(()=>u===null||n===null?new Set:jt(u,n),[u,n]),p=e.authors.includes(`you`)&&e.authors.includes(`claude`),[ee,h]=(0,I.useState)(null),[g,te]=(0,I.useState)(null),[ne,_]=(0,I.useState)(new Set),v=e.threads.filter(e=>!e.resolved||e.id===g),y=JSON.stringify(v.map(e=>[e.id,e.quote,e.heading]));(0,I.useLayoutEffect)(()=>{if(!i.current)return;qt(i.current,f,p?e.authors:[]);let t=zt(i.current,v);for(let e of Array.from(i.current.querySelectorAll(`mark.anchor`)))e.classList.toggle(`active`,e.dataset.thread===g);_(e=>[...e].sort().join()===[...t].sort().join()?e:t)},[l,y,g,a===null,f,p,e.authors.join()]),(0,I.useEffect)(()=>{n!==null&&m.markSeen(t,r).catch(()=>{})},[t,r,n]),(0,I.useEffect)(()=>()=>void m.markSeen(t,r).catch(()=>{}),[t,r]);let b=async()=>{if(a!==null)try{await m.saveDoc(t,a,r),o(null),c(null)}catch(e){c(String(e))}},re=a===null?null:{path:r,label:r,content:a,saved:n??``,readOnly:!1,diskChanged:null,problem:null};return(0,L.jsxs)(`div`,{className:`doc-pane with-threads`,children:[(0,L.jsxs)(`div`,{className:`doc-main ${e.after?`scrolls`:``}`,children:[(0,L.jsxs)(`div`,{className:`doc-tools`,children:[f.size>0&&a===null&&(0,L.jsx)(`button`,{onClick:()=>d(n),title:`Clear the highlights on what changed since you last looked`,children:`Mark read`}),s&&(0,L.jsx)(`span`,{className:`error`,children:s}),e.readOnly&&(0,L.jsx)(`span`,{className:`muted`,children:e.readOnly}),a===null&&!e.readOnly&&(0,L.jsx)(`button`,{onClick:()=>o(n??``),title:`Edit the doc's Markdown; saving makes a new version`,children:n===null?`Write it`:`Edit`}),a!==null&&(0,L.jsxs)(L.Fragment,{children:[(0,L.jsx)(`button`,{className:`primary`,onClick:b,disabled:a===(n??``),children:`Save`}),(0,L.jsx)(`button`,{onClick:()=>o(null),children:`Cancel`})]})]}),re?(0,L.jsx)(Ae,{tab:re,onEdit:o,onSave:b,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):n===null?(0,L.jsx)(`div`,{className:`doc-empty muted`,children:e.empty}):(0,L.jsx)(`div`,{className:`doc`,ref:i,dangerouslySetInnerHTML:{__html:l},onClick:e=>{let t=e.target.closest(`mark.anchor`);t?.dataset.thread&&te(t.dataset.thread);let n=e.target.closest(`a`);if(n){e.preventDefault();let t=n.getAttribute(`href`);t&&/^(https?:|mailto:)/i.test(t)&&Fe(t)}},onMouseUp:()=>{if(e.readOnly)return;let t=i.current&&je(i.current,r);t&&h({quote:t.text,heading:t.heading??null})}}),a===null&&e.after]}),n!==null&&(0,L.jsx)(Ht,{slug:t,doc:r,threads:e.threads,missing:ne,queued:e.queued,sentBy:e.sentBy,readOnly:e.readOnly,draft:ee,onDraftDone:()=>{h(null),window.getSelection()?.removeAllRanges()},active:g,onActive:te})]})}function qt(e,t,n){for(let r of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(r.dataset.line),i=Number(r.dataset.lineEnd),a=Array.from(r.querySelectorAll(`[data-line]`)).map(e=>[Number(e.dataset.line),Number(e.dataset.lineEnd)]),o=!1,s=!1;for(let r=e;r<i;r++)a.some(([e,t])=>r>=e&&r<t)||(t.has(r)&&(o=!0),n[r]===`claude`&&(s=!0));r.classList.toggle(`changed`,o),r.classList.toggle(`by-claude`,s)}}var I,L;function Jt(){return(Jt=e((()=>{I=f(),ke(),Re(),Nt(),De(),C(),Vt(),Gt(),Ee(),L=A(),Kt.__docgenInfo={description:`The item doc, or the plan (\`doc\`): rendered Markdown, with an Edit toggle (CodeMirror on the source, saved through Docket
as a version by you). Showing it marks it seen, and so does leaving it.

Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
the doc too, Claude's blocks have a bar.`,methods:[],displayName:`DocPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`Which doc: the item doc (the default) or the plan.`},after:{required:!1,tsType:{name:`ReactNode`},description:`Shown under the doc, in the same scroll (the plan's worker tasks).`},text:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},empty:{required:!0,tsType:{name:`string`},description:`Shown while there's no doc yet.`},seen:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`The text when you last looked (none: you haven't, so nothing is marked new).`},authors:{required:!0,tsType:{name:`Array`,elements:[{name:`union`,raw:`"you" | "claude"`,elements:[{name:`literal`,value:`"you"`},{name:`literal`,value:`"claude"`}]}],raw:`Author[]`},description:"Who wrote each line of `text`."},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:`The doc's threads.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:"What sends them: the step's decision button (`Threads`)."},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc can't be changed any more (a step you've passed): no editing or new comments.`}}}})))()}function Yt(e){let[t,n]=(0,Zt.useState)(!1),[r,i]=(0,Zt.useState)(!1),[a,o]=(0,Zt.useState)(null),s=async t=>{i(!0),o(null);try{await t.run(),n(!1),e.onDone()}catch(e){o(String(e))}finally{i(!1)}},[c]=e.choices,{keep:l}=e;return(0,R.jsxs)(`div`,{className:`split-button`,children:[a&&(0,R.jsx)(`span`,{className:`error`,children:a}),(0,R.jsx)(`button`,{className:`primary split-main`,onClick:()=>s(c),disabled:r,title:c.detail,children:r?`Sending…`:c.label}),(0,R.jsx)(`button`,{className:`primary split-arrow`,onClick:()=>n(e=>!e),disabled:r,"aria-label":e.more,"aria-expanded":t,children:`▾`}),t&&(0,R.jsxs)(`div`,{className:`split-menu`,role:`menu`,children:[e.choices.map(e=>(0,R.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(e),disabled:r,children:[(0,R.jsx)(`span`,{className:`split-label`,children:e.label}),(0,R.jsx)(`span`,{className:`split-detail muted`,children:e.detail})]},e.label)),(0,R.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(l),disabled:r||!l.enabled,children:[(0,R.jsx)(`span`,{className:`split-label`,children:l.label}),(0,R.jsx)(`span`,{className:`split-detail muted`,children:l.enabled?l.detail:l.why})]})]})]})}function Xt(e){return e===1?`your comment`:`your ${e} comments`}var Zt,R;function Qt(){return(Qt=e((()=>{Zt=f(),R=A(),Yt.__docgenInfo={description:``,methods:[],displayName:`DecisionButton`,props:{choices:{required:!0,tsType:{name:`Array`,elements:[{name:`Choice`}],raw:`Choice[]`},description:`The choices, the default first.`},keep:{required:!0,tsType:{name:`intersection`,raw:`Choice & { enabled: boolean; why: string }`,elements:[{name:`Choice`},{name:`signature`,type:`object`,raw:`{ enabled: boolean; why: string }`,signature:{properties:[{key:`enabled`,value:{name:`boolean`,required:!0}},{key:`why`,value:{name:`string`,required:!0}}]}}]},description:`"No, keep …": what to change goes with it. Off until there's something to send.`},more:{required:!0,tsType:{name:`string`},description:`The arrow's label, e.g. "Other ways to approve the plan".`},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`After any choice went through.`}}}})))()}function $t(e){let{slug:n,flow:r}=e,i=t(r,`plan`),a=!i&&xe(r)&&e.status===`working`,o=ue(r)&&!a,s=te(r),c=r.mode===null?a?`Claude is planning, in plan mode.`:o?`Claude's plan is waiting for you. Comment on it to refine it, or approve it.`:xe(r)?`Claude is planning, in plan mode.`:`No plan yet: submit the brief first.`:nn[r.mode]??`You approved the plan (${r.mode}).`;return(0,tn.jsxs)(`div`,{className:`plan-pane`,children:[(0,tn.jsxs)(`div`,{className:`plan-bar`,children:[(0,tn.jsxs)(`span`,{className:`muted`,children:[a&&(0,tn.jsx)(`span`,{className:`dot busy pulse`}),` `,c]}),o&&(0,tn.jsx)(en,{slug:n,queued:s,onChanged:e.onChanged,onRestarted:e.onRestarted,onApproved:e.onApproved})]}),(0,tn.jsx)(Kt,{slug:n,doc:b,text:r.plan,readOnly:i?`Read-only: you approved it. Start over to plan again.`:void 0,empty:xe(r)?`Claude presents the plan here once it has looked into the brief: the approach, the criteria and the decisions behind them. Select text to comment on it; Claude refines the plan with you.`:`The plan shows here once you submit the brief: Claude researches it in plan mode and presents how the work will be done, for you to refine and approve.`,seen:r.planSeen,authors:r.planAuthors,threads:oe(r,b),queued:s,sentBy:o?`No, keep planning sends them`:`No, keep planning sends them once Claude stops`},n)]})}function en(e){let t=t=>async()=>{await m.submitPlan(e.slug,t)&&e.onRestarted?.(),e.onApproved?.()};return(0,tn.jsx)(Yt,{choices:l.map(e=>({label:e.label,detail:e.detail,run:t(e.approval)})),keep:{label:`No, keep planning`,detail:`Sends ${Xt(e.queued)}; Claude revises the plan.`,why:`Comment on the plan first, to say what to change.`,enabled:e.queued>0,run:()=>m.keepPlanning(e.slug)},more:`Other ways to approve the plan`,onDone:e.onChanged})}var tn,nn;function rn(){return(rn=e((()=>{C(),Jt(),Qt(),Ce(),tn=A(),nn={acceptEdits:`You approved the plan: Claude builds it and auto-accepts edits.`,default:`You approved the plan: Claude builds it and asks before each edit.`},$t.__docgenInfo={description:``,methods:[],displayName:`PlanPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!1,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:`The item's session's status: while Claude works, it's revising the plan.`},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}},en.__docgenInfo={description:`Approve: the main button is Claude's first choice, named; the arrow shows the others.`,methods:[],displayName:`ApproveButton`,props:{slug:{required:!0,tsType:{name:`string`},description:``},queued:{required:!0,tsType:{name:`number`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function an(e){let{slug:t,flow:n,status:r}=e,i=n.mode!==null&&r===`working`,a=n.mode!==null&&r===`blocked`,o=i&&!n.accepted,s=le(n,r),c=s||n.accepted&&n.mode!==null&&n.doc!==null&&!he(r),l=te(n),u=[l>0&&Xt(l),n.docEdited&&`your edits to the doc`].filter(Boolean).join(` and `),d=a?n.accepted?`Claude is publishing the work, and waits on a dialog in its session: answer it in the Claude panel.`:`Claude is building the plan, and waits on a dialog in its session: answer it in the Claude panel. Review what it built once it stops.`:o?`Claude is building the plan. This doc says what it built, and why, as it goes.`:n.accepted?i?`You accepted the work. Claude is publishing it: by default, opening or updating its pull request.`:`You accepted the work as this doc says it is. Docket can't tell whether Claude published it: check the chat, and press Publish to have Claude try.`:s?`Claude has stopped: review what it built. Comment on the doc or edit it to say how the work should be, or accept it.`:n.mode===null?null:`Claude builds the plan here once it starts.`;return(0,on.jsxs)(`div`,{className:`plan-pane`,children:[d&&(0,on.jsxs)(`div`,{className:`plan-bar`,children:[(0,on.jsxs)(`span`,{className:`muted`,children:[i&&(0,on.jsx)(`span`,{className:`dot busy pulse`}),` `,d]}),c&&(0,on.jsx)(Yt,{choices:[{label:n.accepted?`Publish`:`Accept`,detail:n.accepted?`Have Claude publish the work: push it, and open its pull request or update the one already open.`:`Accept the work as this doc says it is, and have Claude publish it: push it, and open or update its pull request.`,run:()=>m.acceptWork(t)}],keep:{label:`No, keep building`,detail:`Sends ${u}; Claude changes the code to match the doc.`,why:`Comment on the doc or edit it first, to say what to change.`,enabled:l>0||n.docEdited,run:()=>m.keepBuilding(t)},more:`Other ways to finish the review`,onDone:e.onChanged})]}),(0,on.jsx)(Kt,{slug:t,text:n.doc,empty:xe(n)?`Review: what Claude built, the decisions behind it and the evidence for each criterion, as it works.`:`Review: what Claude built and why, shared by you and Claude. Submit the brief to start, or write it yourself.`,seen:n.seen,authors:n.authors,threads:oe(n,E),queued:l,sentBy:c?`No, keep building sends them`:`No, keep building sends them once Claude stops`},t)]})}var on;function sn(){return(sn=e((()=>{C(),Jt(),Qt(),Ce(),on=A(),an.__docgenInfo={description:``,methods:[],displayName:`ReviewPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!0,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function cn(e,t=Date.now()/1e3){let n=Math.max(0,t-e);return n<60?`just now`:n<3600?`${Math.floor(n/60)}m ago`:n<86400?`${Math.floor(n/3600)}h ago`:new Date(e*1e3).toLocaleDateString()}function ln(e){let{slug:t}=e,n=e.doc??`doc.md`,[r,i]=(0,un.useState)(null),[a,o]=(0,un.useState)(null),[s,c]=(0,un.useState)(null),[l,u]=(0,un.useState)(null);(0,un.useEffect)(()=>{let e=!0;return m.docHistory(t,n).then(t=>e&&i(t)).catch(t=>e&&u(String(t))),()=>{e=!1}},[t,n,e.current]),(0,un.useEffect)(()=>{if(!a)return c(null);let e=!0;return m.docVersion(t,a,n).then(t=>e&&c(t)).catch(t=>e&&u(String(t))),()=>{e=!1}},[t,n,a]);let d=(0,un.useMemo)(()=>Oe(s??``),[s]),f=(0,un.useMemo)(()=>s===null||e.current===null?new Set:jt(e.current,s),[s,e.current]),p=r?.[0]?.id,h=async r=>{if(await ee(`Restore the version from ${cn(r.at)} ("${r.summary}")? It becomes the doc's newest version; nothing is lost.`,`Restore`))try{await m.restoreDoc(t,r.id,n),e.onRestored()}catch(e){u(String(e))}},g=r?.find(e=>e.id===a);return(0,z.jsxs)(`div`,{className:`doc-pane history`,children:[(0,z.jsxs)(`aside`,{className:`versions`,"aria-label":`Versions`,children:[l&&(0,z.jsx)(`div`,{className:`error`,children:l}),r===null?(0,z.jsx)(`p`,{className:`muted`,children:`Loading…`}):r.length===0?(0,z.jsx)(`p`,{className:`muted`,children:`No versions yet. Every change, by you or Claude, becomes one.`}):(0,z.jsx)(`ol`,{children:r.map(e=>(0,z.jsx)(`li`,{children:(0,z.jsxs)(`button`,{className:`version ${a===e.id?`on`:``}`,"aria-current":a===e.id?`true`:void 0,onClick:()=>o(e.id),children:[(0,z.jsx)(`span`,{className:`who ${e.author}`,children:e.author===`you`?`You`:`Claude`}),(0,z.jsx)(`span`,{className:`summary`,children:e.summary}),(0,z.jsxs)(`span`,{className:`muted small`,children:[cn(e.at),e.id===p&&` · current`]})]})},e.id))})]}),(0,z.jsxs)(`div`,{className:`doc-main`,children:[g&&(0,z.jsxs)(`div`,{className:`doc-tools`,children:[(0,z.jsx)(`span`,{className:`muted`,children:g.id===p?`The current version.`:`Highlighted: what differs from the current doc.`}),g.id!==p&&(0,z.jsx)(`button`,{className:`primary`,onClick:()=>h(g),children:`Restore this version`})]}),s===null?(0,z.jsx)(`div`,{className:`doc-empty muted`,children:`Pick a version to see it.`}):(0,z.jsx)(`div`,{className:`doc`,ref:e=>{if(e)for(let t of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(t.dataset.line),n=Number(t.dataset.lineEnd),r=!1;for(let t=e;t<n;t++)f.has(t)&&(r=!0);t.classList.toggle(`changed`,r)}},dangerouslySetInnerHTML:{__html:d}})]})]})}var un,z;function dn(){return(dn=e((()=>{un=f(),C(),Re(),Nt(),o(),z=A(),ln.__docgenInfo={description:`One doc's history: every version of the item doc, the plan or the brief, newest first, with who
made it. Picking one shows it, with what differs from the current text highlighted. Restoring it
adds it as a new version; nothing in the history is ever lost.`,methods:[],displayName:`History`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof BRIEF_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`BRIEF_DOC`},{name:`PLAN_DOC`}]},description:`Which doc (default the item doc).`},current:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`Its current text, to compare with (and to reload the list when it changes).`},onRestored:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function fn(e){let{item:t,flow:n}=e,[o,s]=(0,gn.useState)(!1),[c,l]=(0,gn.useState)(null),[u,d]=(0,gn.useState)(!1),f=a(n,e.view),ee=we(n),h=p(e.states,t),te=hn(n?n.doc:void 0)&&h===`working`,ne=hn(n?n.plan:void 0)&&h===`working`,_=async()=>{if(n?.brief){s(!0),l(null);try{await m.submitBrief(t.slug,n.brief),e.onChanged(),v(`plan`)}catch(e){l(String(e))}finally{s(!1)}}},v=t=>{d(!1),e.onView(t)},y=tt(e.states,t)[0],re=qe(e.states,t),ie=Be(t,n&&Se(n),e.states);return(0,B.jsxs)(`div`,{className:`item-tab`,children:[(0,B.jsxs)(`header`,{className:`item-head`,children:[(0,B.jsx)(`span`,{className:`item-title`,title:t.title,children:t.title}),n&&(0,B.jsxs)(`span`,{className:`item-status ${ie??`none`}`,title:`What the item needs from you, from its docs and its sessions`,children:[ie&&(0,B.jsx)(`span`,{className:`dot ${Xe(ie)}`}),ie?Ke[ie]:`Not started`]}),y&&(y.task||y.msg||y.kind)&&(0,B.jsxs)(`span`,{className:`item-reason`,title:`${Ge(y)}: ${Ze(y)}`,children:[y.task&&(0,B.jsxs)(`b`,{children:[y.task,`: `]}),Ze(y)]}),re&&!Je(e.shown,re)&&(0,B.jsx)(`button`,{className:`item-chat primary`,onClick:()=>e.onShow(re,{answer:!0}),title:re.kind===`task`?`The ${re.task} session is waiting on a dialog: show it in the Claude panel, to type into`:`The item's session is waiting on a dialog: show it in the Claude panel`,children:`Answer`})]}),(0,B.jsxs)(`nav`,{className:`tracker`,"aria-label":`Item progress`,children:[t.tags.url?(0,B.jsx)(`button`,{className:`link item-source`,onClick:()=>Fe(t.tags.url),title:`Open ${t.id} where it came from: ${t.tags.url}`,children:Tt(t)}):(0,B.jsx)(`span`,{className:`item-source muted`,title:t.id,children:Tt(t)}),(0,B.jsx)(`ol`,{children:ve.map((e,t)=>{let i=n?pe(n,e,h):{text:``,done:!1,busy:!1},a=me(n,e),o=e===`plan`?b:E,s=n&&!a&&e!==`brief`;return(0,B.jsxs)(`li`,{className:`track-step ${i.done?`done`:``} ${ee===e?`current`:``} ${a?`locked`:``}`,children:[t>0&&(0,B.jsx)(`span`,{className:`track-line`,"aria-hidden":!0}),(0,B.jsxs)(`button`,{"aria-current":f===e?`page`:void 0,className:f===e?`on`:``,onClick:()=>v(e),disabled:a,title:a?`Review opens once you approve the plan, and Claude builds it`:void 0,children:[(0,B.jsx)(`span`,{className:`track-dot`,"aria-hidden":!0,children:i.done?`✓`:t+1}),(0,B.jsxs)(`span`,{className:`track-text`,children:[(0,B.jsxs)(`span`,{className:`track-label`,children:[ce[e],(i.busy||s&&(e===`plan`?ne:te))&&(0,B.jsx)(`span`,{className:`dot busy pulse`,"aria-label":`Claude is at work`}),s&&!!r(n,o)&&(0,B.jsxs)(`span`,{className:`count`,title:`Open threads`,children:[`💬`,r(n,o)]}),s&&!!g(n,o)&&(0,B.jsxs)(`span`,{className:`count question`,title:`Questions from Claude`,children:[`?`,g(n,o)]})]}),(0,B.jsx)(`span`,{className:`track-state`,children:i.text})]})]})]},e)})}),(0,B.jsxs)(`span`,{className:`step-action`,children:[n&&i(n)===`brief`&&n.briefSubmitted===null&&f!==`brief`&&(0,B.jsx)(`button`,{className:`primary`,onClick:_,disabled:o||!n.brief?.trim(),title:`Start the item's Claude session with the brief: it plans the work in plan mode for you to approve.`,children:o?`Submitting…`:`Submit brief`}),(0,B.jsx)(`button`,{"aria-pressed":u,className:u?`on`:``,onClick:()=>d(e=>!e),title:`Every version of the ${ce[f].toLowerCase()}, by you or Claude`,children:`History`})]})]}),c&&(0,B.jsx)(`div`,{className:`error item-error`,children:c}),(0,B.jsx)(`div`,{className:`step-body`,children:n&&(u?(0,B.jsx)(mn,{step:f,slug:t.slug,flow:n,onChanged:e.onChanged,onDone:()=>d(!1)}):(0,B.jsx)(pn,{step:f,item:t,flow:n,status:h,onChanged:e.onChanged,onRestarted:e.onRestarted,onAdvance:v}))})]})}function pn(e){let{step:t,item:n,flow:r,status:i,onChanged:a}=e;return t===`brief`?(0,B.jsx)(Pt,{slug:n.slug,flow:r,onChanged:a,onSubmitted:()=>e.onAdvance(`plan`)},n.slug):t===`plan`?(0,B.jsx)($t,{slug:n.slug,flow:r,status:i,onChanged:a,onRestarted:e.onRestarted,onApproved:()=>e.onAdvance(`review`)},n.slug):(0,B.jsx)(an,{slug:n.slug,flow:r,status:i,onChanged:a},n.slug)}function mn({step:e,slug:t,flow:n,onChanged:r,onDone:i}){let a=()=>{r(),i()};return e===`brief`?(0,B.jsx)(ln,{slug:t,doc:u,current:n.brief,onRestored:a},`${t}-brief`):e===`plan`?(0,B.jsx)(ln,{slug:t,doc:b,current:n.plan,onRestored:a},`${t}-plan`):(0,B.jsx)(ln,{slug:t,doc:E,current:n.doc,onRestored:a},`${t}-doc`)}function hn(e){let t=(0,gn.useRef)(null),[,n]=(0,gn.useState)(0),r=Date.now();!t.current||t.current.text===void 0?t.current={text:e,at:0}:t.current.text!==e&&(t.current={text:e,at:r});let i=r-t.current.at<_n;return(0,gn.useEffect)(()=>{if(!i)return;let e=window.setTimeout(()=>n(e=>e+1),_n);return()=>clearTimeout(e)}),i}var gn,B,_n;function vn(){return(vn=e((()=>{gn=f(),ke(),At(),C(),N(),rn(),sn(),dn(),Ce(),$e(),Ue(),B=A(),_n=2e4,fn.__docgenInfo={description:`The item's pinned tab. Submitting the brief opens the item's session and starts its work the first
time. Only you switch the step.`,methods:[],displayName:`ItemTab`,props:{item:{required:!0,tsType:{name:`Item`},description:``},flow:{required:!0,tsType:{name:`union`,raw:`Flow | null`,elements:[{name:`Flow`},{name:`null`}]},description:``},view:{required:!0,tsType:{name:`union`,raw:`View | undefined`,elements:[{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},{name:`undefined`}]},description:``},onView:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(v: View) => void`,signature:{arguments:[{type:{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},name:`v`}],return:{name:`void`}}},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows (App owns it), and how to show another session there.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget, opts?: { answer?: boolean }) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`},{type:{name:`signature`,type:`object`,raw:`{ answer?: boolean }`,signature:{properties:[{key:`answer`,value:{name:`boolean`,required:!1}}]}},name:`opts`}],return:{name:`void`}}},description:"`answer`: opened by Answer, to type into its dialog."},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`A doc changed here (a save, submit or restore): read it again.`},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`Approving the plan with clear context started a new session: attach the Claude panel to it.`}}}})))()}function yn({item:e,states:t,shown:n,onShow:r}){let i=We(t,e);if(!i)return(0,V.jsxs)(`div`,{className:`session-tree empty`,children:[(0,V.jsx)(`p`,{className:`muted`,children:`No Claude session is running for this item.`}),(0,V.jsx)(`button`,{onClick:()=>r({kind:`worker`,slug:e.slug}),children:`Open the session in the Claude panel`})]});let a=e=>{let t=Je(e.target,n);return(0,V.jsxs)(`li`,{children:[(0,V.jsxs)(`button`,{className:`session-node ${t?`on`:``}`,"aria-current":t?`true`:void 0,onClick:()=>r(e.target),title:t?`Shown in the Claude panel`:`Show in the Claude panel`,children:[(0,V.jsx)(`span`,{className:`dot ${e.status===`working`?`busy pulse`:e.status===`blocked`?`err`:e.status===`unknown`?``:`ok`}`}),(0,V.jsx)(`span`,{className:`session-label`,children:e.label}),e.reason&&(0,V.jsx)(`span`,{className:`session-reason`,title:e.reason,children:e.reason}),(0,V.jsx)(`span`,{className:`session-status muted`,children:Cn[e.status]})]}),e.children.length>0&&(0,V.jsx)(`ul`,{children:e.children.map(a)})]},e.agent||e.label)};return(0,V.jsx)(`nav`,{className:`session-tree`,"aria-label":`The item's sessions`,children:(0,V.jsx)(`ul`,{children:a(i)})})}function bn(e){return(e.status===`unknown`?0:1)+e.children.reduce((e,t)=>e+bn(t),0)}function xn(e){let[t,n]=(0,Sn.useState)(!1),r=(0,Sn.useRef)(null),i=We(e.states,e.item),a=i?bn(i):0,o=i?[i,...i.children].some(e=>e.status===`blocked`):!1;return(0,Sn.useEffect)(()=>{if(!t)return;let e=e=>{r.current&&!r.current.contains(e.target)&&n(!1)};return document.addEventListener(`mousedown`,e),()=>document.removeEventListener(`mousedown`,e)},[t]),(0,V.jsxs)(`div`,{className:`sessions-menu`,ref:r,children:[(0,V.jsxs)(`button`,{className:`link ${t?`on`:``}`,"aria-expanded":t,"aria-haspopup":`true`,onClick:()=>n(e=>!e),title:`The item's Claude sessions`,children:[o&&(0,V.jsx)(`span`,{className:`dot err`,"aria-label":`A session is waiting on you`}),`Sessions`,a?` (${a})`:``]}),t&&(0,V.jsx)(`div`,{className:`sessions-pop`,children:(0,V.jsx)(yn,{item:e.item,states:e.states,shown:e.shown,onShow:t=>{e.onShow(t),n(!1)}})})]})}var Sn,V,Cn;function wn(){return(wn=e((()=>{Sn=f(),Ue(),V=A(),Cn={working:`working`,blocked:`waiting on you`,idle:`idle`,done:`idle`,unknown:`not running`},yn.__docgenInfo={description:``,methods:[],displayName:`SessionTree`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows now.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}},xn.__docgenInfo={description:`The Claude panel's Sessions switcher: how many of the item's sessions run, and the tree of them to
pick from. Picking one shows it in the panel and closes the list.`,methods:[],displayName:`SessionsMenu`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:``},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}}})))()}var H,Tn,En,Dn,On,kn,An;function jn(){return(jn=e((()=>{H=A(),Tn=({size:e=16,children:t})=>(0,H.jsx)(`svg`,{width:e,height:e,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:2,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":!0,focusable:`false`,children:t}),En=e=>(0,H.jsxs)(Tn,{...e,children:[(0,H.jsx)(`rect`,{x:`3`,y:`4`,width:`18`,height:`16`,rx:`2`}),(0,H.jsx)(`path`,{d:`M9 4v16`})]}),Dn=e=>(0,H.jsx)(Tn,{...e,children:(0,H.jsx)(`path`,{d:`M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z`})}),On=e=>(0,H.jsx)(Tn,{...e,children:(0,H.jsx)(`path`,{d:`M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z`})}),kn=e=>(0,H.jsxs)(Tn,{...e,children:[(0,H.jsx)(`path`,{d:`M4 17l6-5-6-5`}),(0,H.jsx)(`path`,{d:`M12 19h8`})]}),An=e=>(0,H.jsx)(Tn,{...e,children:(0,H.jsx)(`path`,{d:`M3 5h18l-7 8v6l-4 2v-8z`})}),En.__docgenInfo={description:`A window with its left panel marked: the Docket panel.`,methods:[],displayName:`PanelLeftIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Dn.__docgenInfo={description:`A speech bubble: the Claude panel.`,methods:[],displayName:`ChatIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},On.__docgenInfo={description:`A folder: the file tree.`,methods:[],displayName:`FolderIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},kn.__docgenInfo={description:`A prompt: the terminal.`,methods:[],displayName:`TerminalIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},An.__docgenInfo={description:`A funnel: the docket panel's filters.`,methods:[],displayName:`FilterIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}}})))()}function Mn(){let[e,t]=(0,Fn.useState)(null),[n,r]=(0,Fn.useState)(()=>localStorage.getItem(In));(0,Fn.useEffect)(()=>{let e=!1,n=ae(`update-status`,n=>{e=!0,t(n.payload)});return m.updateStatus().then(n=>e||t(n)),()=>void n.then(e=>e())},[]);let i=e&&e.state!==`off`&&e.state!==`current`?e:null;return{status:i,folded:!!i&&n===Ln(i),setFolded:e=>{let t=e&&i?Ln(i):``;localStorage.setItem(In,t),r(t)}}}function Nn({update:{status:e,folded:t,setFolded:n}}){if(!e||t)return null;let r=e.state===`available`?e.count-e.titles.length:0;return(0,U.jsxs)(`section`,{className:`update-popup`,role:`status`,"aria-label":Rn[e.state],children:[(0,U.jsxs)(`strong`,{children:[Rn[e.state],e.state===`available`&&e.count>0&&(0,U.jsxs)(`span`,{className:`muted`,children:[` · `,e.count===1?`1 change`:`${e.count} changes`]})]}),e.state===`available`&&(0,U.jsxs)(U.Fragment,{children:[e.titles.length>0&&(0,U.jsxs)(`ul`,{children:[e.titles.map((e,t)=>(0,U.jsx)(`li`,{title:e,children:e},t)),r>0&&(0,U.jsxs)(`li`,{className:`muted`,children:[`and `,r,` more`]})]}),(0,U.jsx)(`p`,{className:`muted`,children:`Docket builds the update, then restarts. Claude sessions keep running; terminals close.`})]}),e.state===`updating`&&(0,U.jsxs)(U.Fragment,{children:[(0,U.jsxs)(`p`,{children:[e.step,`…`]}),(0,U.jsx)(`p`,{className:`muted`,children:`You can keep working. Docket restarts when it's ready. Claude sessions keep running; terminals close.`})]}),e.state===`failed`&&(0,U.jsxs)(U.Fragment,{children:[(0,U.jsx)(`p`,{children:`You're still on the version you had.`}),(0,U.jsx)(`pre`,{children:e.message})]}),(0,U.jsxs)(`div`,{className:`update-actions`,children:[e.state===`failed`&&(0,U.jsx)(`button`,{onClick:()=>Me(e.log),children:`Show log`}),(0,U.jsx)(`button`,{onClick:()=>n(!0),children:e.state===`updating`?`Hide`:`Later`}),e.state!==`updating`&&(0,U.jsx)(`button`,{className:`primary`,onClick:()=>m.installUpdate(),children:e.state===`failed`?`Retry`:`Update`})]})]})}function Pn({update:{status:e,folded:t,setFolded:n}}){return!e||!t?null:(0,U.jsx)(`button`,{className:`update-button`,onClick:()=>n(!1),children:e.state===`available`?`Update`:e.state===`updating`?`Updating…`:`Update failed`})}var Fn,U,In,Ln,Rn;function zn(){return(zn=e((()=>{Fn=f(),fe(),ke(),C(),U=A(),In=`docket.updateFolded`,Ln=e=>e.state===`failed`?`failed:${e.commit}`:e.commit,Rn={available:`Update available`,updating:`Updating Docket`,failed:`Update failed`},Nn.__docgenInfo={description:``,methods:[],displayName:`UpdatePopup`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}},Pn.__docgenInfo={description:`Stands in for the folded popup, in the bottom bar.`,methods:[],displayName:`UpdateButton`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}}})))()}function Bn({items:e,onDocket:t,onOpen:n}){let[r,i]=(0,Vn.useState)([]),[a,o]=(0,Vn.useState)([]),[s,c]=(0,Vn.useState)([]),l=(0,Vn.useCallback)(()=>{m.listSources().then(i),m.listDockets().then(o),m.listWorkspaces().then(c)},[]);(0,Vn.useEffect)(()=>{l();let e=[ae(`sources-changed`,l),ae(`dockets-changed`,l)];return()=>e.forEach(e=>e.then(e=>e()))},[l]);let u=t=>e.filter(t).length,d=[...y.map(e=>[re[e].toLowerCase(),u(t=>t.status===e)]),[`with a session`,u(e=>!!e.session)],[`closed at source`,u(e=>e.sourceState===`closed`&&be(e.status))]];return(0,W.jsxs)(`div`,{className:`page home`,children:[(0,W.jsx)(`h2`,{children:`All dockets`}),(0,W.jsx)(`p`,{className:`muted`,children:`Each docket is a queue filled by its sources, and each source names the workspace its items are worked in. Pick a docket to manage it with Claude, or an item in the queue to work on it.`}),(0,W.jsx)(`div`,{className:`stats`,children:d.map(([e,t])=>(0,W.jsxs)(`div`,{className:`stat`,children:[(0,W.jsx)(`strong`,{children:t}),(0,W.jsx)(`span`,{children:e})]},e))}),a.length?a.map(e=>(0,W.jsxs)(`section`,{className:`docket-summary`,children:[(0,W.jsxs)(`h3`,{className:`link-head`,onClick:()=>t(e.name),children:[(0,W.jsx)(`span`,{className:`dot ${st(e.name,r,s)}`}),e.name,(0,W.jsxs)(`span`,{className:`muted`,children:[` `,`· `,u(t=>t.docket?.name===e.name&&t.status===`triage`),` to triage ·`,` `,u(t=>t.docket?.name===e.name&&be(t.status)),` active ·`,` `,[...new Set(r.filter(t=>t.docket===e.name&&t.workspace).map(Te))].join(`, `)||`no workspace`]})]}),(0,W.jsx)(`ul`,{className:`home-list`,children:r.filter(t=>t.docket===e.name).map(t=>(0,W.jsxs)(`li`,{onClick:()=>n({kind:`source`,docket:e.name,name:t.name}),children:[(0,W.jsx)(`span`,{className:`dot ${nt(t)}`}),h(t),(0,W.jsxs)(`span`,{className:`muted`,children:[` `,`· `,t.plugin,t.paused?` · paused`:``,t.status.lastError?` · ${t.status.lastError}`:``]})]},t.name))})]},e.name)):(0,W.jsx)(`p`,{className:`muted`,children:`No dockets yet. Make one with + at the top of the queue.`})]})}var Vn,W;function Hn(){return(Hn=e((()=>{Vn=f(),fe(),C(),c(),ot(),W=A(),Bn.__docgenInfo={description:`Every docket at a glance: what's in each and how its sources are doing. Pick one to manage it.`,methods:[],displayName:`AllDocketsPage`,props:{items:{required:!0,tsType:{name:`Array`,elements:[{name:`Item`}],raw:`Item[]`},description:``},onDocket:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(name: string) => void`,signature:{arguments:[{type:{name:`string`},name:`name`}],return:{name:`void`}}},description:``},onOpen:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(p: Page) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "home" }
| { kind: "item" }
| { kind: "settings" }
| { kind: "new-docket" }
| { kind: "source"; docket: string; name: string | null }
| { kind: "workspace"; name: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "home" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"home"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "item" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"item"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "settings" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"settings"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "new-docket" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"new-docket"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "source"; docket: string; name: string | null }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"source"`,required:!0}},{key:`docket`,value:{name:`string`,required:!0}},{key:`name`,value:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}],required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "workspace"; name: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"workspace"`,required:!0}},{key:`name`,value:{name:`string`,required:!0}}]}}]},name:`p`}],return:{name:`void`}}},description:``}}}})))()}function Un({area:e,edge:t,size:n,min:r,max:i,onResize:a,onDone:o,label:s}){let c=(0,Wn.useRef)(null),l=t===`top`,u=t===`right`?1:-1,d=e=>l?e.clientY:e.clientX;return(0,Gn.jsx)(`div`,{className:`splitter ${t}`,style:{gridArea:e},role:`separator`,"aria-orientation":l?`horizontal`:`vertical`,"aria-label":s,onPointerDown:e=>{e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),c.current={start:d(e),size:n},document.body.classList.add(l?`resizing-v`:`resizing-h`)},onPointerMove:e=>{let t=c.current;t&&a(Math.round(Math.min(i,Math.max(r,t.size+u*(d(e)-t.start)))))},onPointerUp:e=>{c.current&&(c.current=null,e.currentTarget.releasePointerCapture(e.pointerId),document.body.classList.remove(`resizing-v`,`resizing-h`),o())}})}var Wn,Gn;function Kn(){return(Kn=e((()=>{Wn=f(),Gn=A(),Un.__docgenInfo={description:"A drag handle on one edge of a grid area. Dragging changes that panel's size in px.\n`edge` is the side of the area the handle sits on; dragging away from the panel grows it.",methods:[],displayName:`Splitter`,props:{area:{required:!0,tsType:{name:`string`},description:``},edge:{required:!0,tsType:{name:`union`,raw:`"left" | "right" | "top"`,elements:[{name:`literal`,value:`"left"`},{name:`literal`,value:`"right"`},{name:`literal`,value:`"top"`}]},description:``},size:{required:!0,tsType:{name:`number`},description:``},min:{required:!0,tsType:{name:`number`},description:``},max:{required:!0,tsType:{name:`number`},description:``},onResize:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(px: number) => void`,signature:{arguments:[{type:{name:`number`},name:`px`}],return:{name:`void`}}},description:``},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},label:{required:!0,tsType:{name:`string`},description:``}}}})))()}function qn(e,t,n=null){if(e.kind===`settings`||e.kind===`workspace`)return{key:`settings`,spec:{kind:`settings-shell`}};let r=e=>({key:`docket:${e}`,spec:{kind:`docket-shell`,name:e}});if(e.kind===`source`)return r(e.docket);if(e.kind===`home`&&n)return r(n);if(e.kind===`item`&&t){let e=t.docket?.dirs[0]??t.docket?.cwd??``;return{key:`item:${t.slug}:${e}`,spec:{kind:`shell`,slug:t.slug}}}return{key:`home`,spec:{kind:`home`}}}function Jn(e,t,n=8){let r=t.key.startsWith(`item:`)?t.key.split(`:`).slice(0,2).join(`:`)+`:`:null;return[t,...e.filter(e=>e.key!==t.key&&!(r&&e.key.startsWith(r)))].slice(0,n)}function Yn(){return(Yn=e((()=>{})))()}function Xn(e,t,n=100){if(Qn(er(e),t))return e;let r=[...e.list.slice(0,e.at+1),t].slice(-n);return{list:r,at:r.length-1}}function Zn(e,t){if(Qn(er(e),t))return e;let n=[...e.list];return n[e.at]=t,{list:n,at:e.at}}var Qn,$n,er,tr,nr,rr,ir;function ar(){return(ar=e((()=>{Qn=(e,t)=>!!e&&e.ctx===t.ctx&&e.tab===t.tab,$n=e=>({list:[e],at:0}),er=e=>e.list[e.at],tr=e=>e.at>0,nr=e=>e.at<e.list.length-1,rr=e=>tr(e)?{...e,at:e.at-1}:e,ir=e=>nr(e)?{...e,at:e.at+1}:e})))()}function or(){let e=j(!0,m.openOrchestrator);return(0,K.jsx)(gt,{session:e.session,onRetry:e.open,onExit:e.ended})}function sr(e,t){(0,G.useEffect)(()=>{let n,r=ae(e,()=>{clearTimeout(n),n=window.setTimeout(t,150)});return()=>{clearTimeout(n),r.then(e=>e())}},[e,t])}function cr({name:e,on:t,onClick:n,icon:r,disabled:i}){return(0,K.jsx)(`button`,{className:`icon-toggle ${t?`on`:``}`,onClick:n,disabled:i,title:e,"aria-label":e,"aria-pressed":t,children:r})}function lr(e,t){let[n,r]=(0,G.useState)(()=>{let n=localStorage.getItem(e);return n===null?t:n===`1`});return[n,()=>r(t=>(localStorage.setItem(e,t?`0`:`1`),!t))]}function ur(e,t){try{return JSON.parse(localStorage.getItem(e)??`null`)??t}catch{return t}}function dr(){try{return{...pr,...JSON.parse(localStorage.getItem(`docket.layout`)??`{}`)}}catch{return pr}}function fr(){let[e,t]=(0,G.useState)([]),[n,r]=(0,G.useState)(null),[i,a]=(0,G.useState)(null),[o,s]=(0,G.useState)([]),[c,l]=(0,G.useState)({}),[u,d]=(0,G.useState)(()=>ur(`docket.views`,{})),[f,p]=(0,G.useState)({state:`none`}),[h,g]=(0,G.useState)(null),te=async(e,t)=>{g(e);try{await t()}catch(e){p({state:`error`,msg:String(e)})}finally{g(t=>t===e?null:t)}},[ne,_]=(0,G.useState)(Ve),[v,y]=(0,G.useState)(!0),[b,re]=(0,G.useState)(null),[ie,x]=(0,G.useState)({}),[oe,se]=(0,G.useState)({sources:[],workspaces:[]}),S=b??[],[C,ce]=(0,G.useState)(()=>localStorage.getItem(`docket.docket`)??``),le=e=>{localStorage.setItem(`docket.docket`,e),ce(e)},ue=e.some(e=>!e.docket),de=[...S].sort((e,t)=>e.name.localeCompare(t.name))[0]?.name??``,fe=C===`\0none`&&ue?et:b?S.length?S.some(e=>e.name===C)?C:de:``:C===`\0none`?``:C,[pe]=(0,G.useState)(()=>{let e=ur(`docket.openTabs`,[]),t=localStorage.getItem(`docket.activeTab`);return{open:e,ctx:t!==null&&e.includes(t)?t:e[0]??``}}),me=(0,G.useRef)(!1),[w,he]=(0,G.useState)(pe.open),[ge,_e]=(0,G.useState)(()=>$n({ctx:pe.ctx,tab:pe.ctx})),T=er(ge);(0,G.useEffect)(()=>localStorage.setItem(`docket.openTabs`,JSON.stringify(w)),[w]),(0,G.useEffect)(()=>localStorage.setItem(`docket.activeTab`,T.ctx),[T.ctx]),(0,G.useEffect)(()=>localStorage.setItem(`docket.views`,JSON.stringify(u)),[u]);let ve=bt(T.ctx),E=T.ctx?ve.slug:null,D=E!==null,ye=T.ctx?ve.page:{kind:`home`},O=ve.docket===`\0none`?null:ve.docket,k=T.ctx===Ot,xe=Mn(),[Se,Ce]=lr(`docket.queue`,!0),[we,Te]=lr(`docket.filters`,!0),[Ee,De]=lr(`docket.chat`,!0),[Oe,ke]=lr(`docket.shell`,!0),[Ae,je]=(0,G.useState)([]),[Me,Fe]=(0,G.useState)(dr),Ie=e=>t=>Fe(n=>({...n,[e]:t})),Le=()=>Fe(e=>(localStorage.setItem(`docket.layout`,JSON.stringify(e)),e)),Re=e=>{if(!e.ctx)return;he(t=>Ct(t,e.ctx));let{page:t,docket:n}=bt(e.ctx);e.ctx.startsWith(`docket:`)?le(e.ctx.slice(7)):t.kind===`source`&&n&&le(n)},A=(e,t=!1)=>{Re(e),_e(n=>t?Zn(n,e):Xn(n,e))},Be=(e,t=!1)=>A({ctx:e,tab:e},t),Ue=e=>{let t=e(ge);t!==ge&&(Re(er(t)),_e(t))},We=()=>Ue(rr),Ge=()=>Ue(ir),Ke=e=>Be(Et(e)),qe=e=>Be(Dt(e)),Je=e=>{e.kind!==`item`&&Be(xt(e,fe))},Xe=e=>A({ctx:T.ctx,tab:e}),Ze=e=>{let{open:t,next:n}=wt(w,e);he(t),T.ctx===e&&A({ctx:n,tab:n})},Qe=e=>{let t=w.includes(e)?e:w[0]??``;A({ctx:t,tab:t},!0)},$e=e=>{e.kind===`source`&&e.name&&T.ctx===`source:${e.docket}:`&&he(e=>e.filter(e=>e!==T.ctx)),Je(e)},tt={goBack:We,goForward:Ge},nt=(0,G.useRef)(tt);nt.current=tt,(0,G.useEffect)(()=>{let e=e=>{if(!(!(e.metaKey||e.ctrlKey)||e.altKey||e.shiftKey)){if(e.key===`[`)nt.current.goBack();else if(e.key===`]`)nt.current.goForward();else return;e.preventDefault()}};return window.addEventListener(`keydown`,e),()=>window.removeEventListener(`keydown`,e)},[]);let j=e.find(e=>e.slug===E)??null,[at,ot]=lr(`docket.files`,!1),ut=(0,G.useRef)(null),mt=(0,G.useCallback)(()=>{m.listItems().then(t),m.itemProgress().then(l)},[]),ht=(0,G.useCallback)(()=>{E&&(m.readSelection(E).then(r),m.readFlow(E).then(a))},[E]);(0,G.useEffect)(mt,[mt]),(0,G.useEffect)(()=>{a(null)},[E]),(0,G.useEffect)(()=>{m.agentStatuses().then(e=>s(e??[]));let e=ae(`agent-status`,e=>s(e.payload));return()=>void e.then(e=>e())},[]),(0,G.useEffect)(ht,[ht]),sr(`items-changed`,mt),sr(`items-changed`,ht);let gt=(0,G.useCallback)(()=>{m.listDockets().then(re)},[]),_t=(0,G.useCallback)(()=>{Promise.all([m.listDockets(),m.listSources(),m.listWorkspaces()]).then(([e,t,n])=>{x(Object.fromEntries(e.map(e=>[e.name,st(e.name,t,n)]))),se({sources:t,workspaces:n})}).catch(()=>{})},[]);(0,G.useEffect)(_t,[_t]),sr(`dockets-changed`,_t),sr(`sources-changed`,_t),(0,G.useEffect)(()=>{if(!b)return;let e=new Set(b.map(e=>e.name)),t=t=>{let n=bt(t).docket;return!n||n===`\0none`||e.has(n)},n=Dt(fe),r=!me.current;me.current=!0;let i=T.ctx&&!t(T.ctx)||r&&!T.ctx;he(e=>{let a=e.filter(t);return i||r&&!a.length?Ct(a,n):a.length===e.length?e:a}),_e(e=>{let i=er(e);return i.ctx&&!t(i.ctx)||r&&!i.ctx?Zn(e,{ctx:n,tab:n}):e})},[b]),(0,G.useEffect)(gt,[gt]),sr(`dockets-changed`,gt);let yt=D?j?.docket?.name??null:O,Tt=D?E:null;(0,G.useEffect)(()=>{m.setFocus(yt,Tt).catch(()=>{})},[yt,Tt]);let kt=D?`item:${E}`:``;(0,G.useEffect)(()=>{_(D&&E?{kind:`worker`,slug:E}:Ve),y(!0)},[kt]),(0,G.useEffect)(()=>{if(p({state:`none`}),!E)return;let e=!0;return m.sessionAlive(E).then(t=>e&&t&&p({state:`live`,n:Date.now()})),()=>{e=!1}},[E]),(0,G.useEffect)(()=>{E&&f.state===`none`&&o.some(e=>e.slug===E&&!e.task&&e.status!==`unknown`)&&p({state:`live`,n:Date.now()})},[E,o,f]);let At=()=>{E&&(p({state:`opening`}),m.openItem(E).then(()=>p({state:`live`,n:Date.now()})).catch(e=>p({state:`error`,msg:String(e)})))},jt=async()=>{if(!j)return;let e=j.docket,t=`End this item's Claude session?

`+(e?.dirs.length?`This deletes the item's working folders:\n${e.dirs.join(`
`)}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`:``)+(e?`The item stays in docket ${e.name} with its notes, brief, plan and review. Opening a session again prepares its folders fresh.`:`Its notes, brief, plan and review are kept.`);if(!await ee(t,e?.dirs.length?`End and delete`:`End session`))return;let n=j.slug;await te(n,async()=>{let t=await m.closeItem(n);if(t.length&&e){if(await ee(`Claude has stopped, but the item's working folders couldn't be deleted:\n\n${t.join(`
`)}\n\nYou can fix this (e.g. enable the plugin in Settings) and End session again.

Or end anyway and leave the folders on disk?`,`End anyway`)){let t=await m.closeItem(n,!0);p(t.length?{state:`error`,msg:`Ended. These were left on disk: ${e.dirs.join(`, `)}`}:{state:`none`})}else p({state:`error`,msg:`Cleanup failed: ${t.join(`; `)}`})}else p({state:`none`})}),mt(),ht()},Mt=async()=>{if(!j)return;let e=`Start this item over?

This ends its session, and deletes:
- your approval of the plan
- the plan and the item doc (their History keeps every version)
- the item's notes
- comments and replies on the docs

`+(j.docket?.dirs.length?`It also deletes the item's working folders:\n${j.docket.dirs.join(`
`)}\n\n`:``)+`The item and its source text stay. Start then plans it afresh.`;await ee(e,`Start over`)&&(await te(j.slug,async()=>{let e=await m.startOver(j.slug);p(e.length?{state:`error`,msg:`Started over, but cleanup failed: ${e.join(`; `)}`}:{state:`none`})}),mt(),ht())},Nt=e=>{E&&m.saveSelection(E,e).then(()=>r(e))},Pt=e=>{let t=f,n=o.some(t=>t.slug===e.slug&&!t.task);return h===e.slug?(0,K.jsx)(`div`,{className:`chat-empty`,children:(0,K.jsx)(`p`,{children:`Ending the item's session…`})}):t.state===`live`?(0,K.jsx)(vt,{spec:{kind:`chat`,slug:e.slug},onExit:()=>p({state:`ended`})},`chat-${e.slug}-${t.n}`):(0,K.jsxs)(`div`,{className:`chat-empty`,children:[t.state===`opening`&&(0,K.jsx)(`p`,{children:`Starting the item's session…`}),t.state===`error`&&(0,K.jsx)(`p`,{className:`error`,children:t.msg}),t.state===`ended`&&(0,K.jsx)(`p`,{children:`The view detached or the item's session ended.`}),t.state===`none`&&(0,K.jsx)(`p`,{children:`The item's Claude session plans the work in plan mode, builds it once you approve, and keeps the item doc. Submit the item's brief to start its work, or open it here and talk to it. Docket, above, goes back to the orchestrator.`}),t.state!==`opening`&&(0,K.jsx)(`div`,{className:`start-row`,children:(0,K.jsx)(`button`,{className:`primary`,onClick:At,children:t.state===`ended`||n?`Reopen session`:`Open session`})}),e.docket?(0,K.jsxs)(`p`,{className:`hint`,children:[`Runs in docket `,(0,K.jsx)(`strong`,{children:e.docket.name}),` · `,(0,K.jsx)(`code`,{children:e.docket.cwd}),e.docket.dirs.length===0&&` · its workspace prepares what it needs (e.g. a worktree) when the session starts`,e.docket.dirs.length>0&&(0,K.jsxs)(K.Fragment,{children:[` `,`with access to`,` `,e.docket.dirs.map((e,t)=>(0,K.jsxs)(`span`,{children:[t?`, `:``,(0,K.jsx)(`code`,{children:e})]},e))]})]}):(0,K.jsx)(`p`,{className:`hint`,children:`Runs in the item's own folder: it is in no docket (its source is gone).`})]})},Ft=(e,t)=>{_(e),y(!t?.answer),Ee||De()},M=D?j:null,N=ze(ne,M),It=(0,K.jsxs)(`div`,{className:`chat-head`,children:[(0,K.jsx)(`nav`,{className:`crumbs`,"aria-label":`Claude sessions`,children:He(N,M).map((e,t)=>(0,K.jsxs)(G.Fragment,{children:[t>0&&(0,K.jsx)(`span`,{className:`crumb-sep`,children:`›`}),(0,K.jsx)(`button`,{className:`link crumb ${e.current?`on`:``}`,"aria-current":e.current?`page`:void 0,"aria-label":e.aria,title:e.title,onClick:()=>_(e.target),children:e.label})]},t))}),M&&(0,K.jsx)(xn,{item:M,states:o,shown:N,onShow:_}),N.kind===`worker`&&j&&(0,K.jsxs)(K.Fragment,{children:[j.sourceState===`closed`&&(0,K.jsx)(`span`,{className:`badge warn`,children:`closed at source`}),(f.state===`live`||j.session||!!j.docket?.dirs.length)&&f.state!==`opening`&&h!==j.slug&&(0,K.jsx)(`button`,{className:`end-session`,onClick:jt,title:`End the item's session and delete its working folders`,children:`End session`}),f.state!==`opening`&&h!==j.slug&&(i?.started||i?.doc!=null||f.state===`live`||!!j.session)&&(0,K.jsx)(`button`,{className:`end-session`,onClick:Mt,title:`End the session and forget its plan, doc, notes and comments, to plan the item afresh`,children:`Start over`})]}),N.kind===`task`&&(0,K.jsx)(`button`,{className:`link watch-toggle`,"aria-pressed":v,onClick:()=>y(e=>!e),title:v?`Type into the session, to answer a dialog`:`Watch the session read-only: no typing, no resizing it`,children:v?`Type`:`Watch`}),(0,K.jsx)(`button`,{className:`link hide-chat`,onClick:De,title:`Hide the Claude panel`,"aria-label":`Hide the Claude panel`,children:`«`})]}),Lt=j&&(0,K.jsxs)(K.Fragment,{children:[n&&(0,K.jsxs)(`div`,{className:`chip`,title:n.text,children:[(0,K.jsxs)(`span`,{children:[`Highlight`,n.heading?` · ${n.heading}`:n.doc.startsWith(`/`)?` · ${n.doc.split(`/`).pop()}`:``,`: “`,n.text.slice(0,80),n.text.length>80?`…`:``,`” — goes with your next message to the item's session`]}),(0,K.jsx)(`button`,{onClick:()=>m.clearSelection(j.slug).then(()=>r(null)),"aria-label":`Clear highlight`,children:`×`})]}),(0,K.jsx)(`div`,{className:`chat-pane`,children:Pt(j)})]}),Rt=qn(ye,j,O);Oe&&Ae[0]?.key!==Rt.key&&je(Jn(Ae,Rt));let zt=T.ctx?D?j?{loadRoots:()=>m.itemRoots(j.slug),rootsKey:`${j.slug}:${JSON.stringify(j.docket)}`,guardDataDir:!0,bound:!!j.docket}:null:{loadRoots:()=>b?m.docketRoots(O).then(e=>(ut.current=e[0]?.path??null,e)):Promise.resolve([]),rootsKey:`${T.ctx}:${!!b}`,guardDataDir:!1,bound:!0,showInTree:e=>!!ut.current&&Pe(ut.current,e,O?`docket`:`all`)}:null,Bt=at&&!!zt,Vt=Oe,Ht=[];Ee&&Ht.push([`chat`,`${Me.chat}px`]),Ht.push([`viewer`,`minmax(0, 1fr)`]),Bt&&Ht.push([`files`,`${Me.files}px`]);let Ut=e=>`"${Ht.map(([t])=>t===`viewer`?e:t).join(` `)}"`,Wt={gridTemplateColumns:Ht.map(([,e])=>e).join(` `),gridTemplateRows:Vt?`minmax(0, 1fr) ${Me.shell}px`:`minmax(0, 1fr)`,gridTemplateAreas:Vt?`${Ut(`viewer`)} ${Ut(`shell`)}`:Ut(`viewer`)},P=Math.max(240,Math.round(window.innerWidth*.6)),F=T.ctx?St(T.ctx,e,et,oe):`Docket`,Gt={canBack:tr(ge),canForward:nr(ge),back:We,forward:Ge},Kt=t=>{let{page:n,slug:r,docket:a}=bt(t);if(r!==null){let t=e.find(e=>e.slug===r);return t?(0,K.jsx)(fn,{item:t,flow:i,view:u[t.slug],onView:e=>d(n=>({...n,[t.slug]:e})),states:o,shown:N,onShow:Ft,onChanged:ht,onRestarted:()=>p({state:`live`,n:Date.now()})}):(0,K.jsx)(`div`,{className:`placeholder`,children:`This item is no longer in the queue.`})}let s=a===`\0none`?null:a;return(0,K.jsx)(`div`,{className:`page-area`,children:n.kind===`settings`?(0,K.jsx)(dt,{onOpen:Je,onFile:Xe}):n.kind===`new-docket`?(0,K.jsx)(lt,{onCreated:async e=>{re(await m.listDockets()),he(e=>e.filter(e=>e!==t)),qe(e)},onCancel:()=>Ze(t)}):n.kind===`source`?(0,K.jsx)(it,{docket:n.docket,name:n.name,onOpen:$e,onDocket:qe,onGone:()=>Ze(t)}):n.kind===`workspace`?(0,K.jsx)(pt,{name:n.name,onFile:Xe,onGone:()=>Ze(t)}):s?(0,K.jsx)(rt,{name:s,items:e,onOpen:Je,onGone:()=>Ze(t)},s):(0,K.jsx)(Bn,{items:e,onDocket:qe,onOpen:Je})})},qt=w.map(t=>({id:t,label:St(t,e,et,oe),render:()=>Kt(t)})),I=e.filter(e=>e.status===`triage`).length,L=e.filter(e=>be(e.status)).length;return(0,K.jsxs)(`div`,{className:`app`,style:{gridTemplateColumns:Se?`${Me.queue}px minmax(0, 1fr)`:`0 minmax(0, 1fr)`},children:[(0,K.jsxs)(`div`,{className:`docket-panel`,hidden:!Se,children:[(0,K.jsxs)(`div`,{className:`bar top`,children:[(0,K.jsx)(`strong`,{children:`Docket`}),(0,K.jsxs)(`div`,{className:`bar-actions`,children:[(0,K.jsx)(cr,{name:`Filters`,on:we,onClick:Te,icon:(0,K.jsx)(An,{})}),(0,K.jsx)(`button`,{className:`link new-docket`,"aria-label":`New docket`,title:`New docket`,onClick:()=>Je({kind:`new-docket`}),children:`+`})]})]}),(0,K.jsx)(Ye,{items:e,dockets:S,dots:ie,sources:oe.sources,docket:fe,states:o,progress:c,showFilters:we,onDocket:qe,home:!D,selected:D?E:null,onSelect:Ke}),(0,K.jsx)(`div`,{className:`bar bottom`,children:(0,K.jsxs)(`span`,{className:`muted`,children:[I,` to triage · `,L,` active`]})})]}),Se&&(0,K.jsx)(Un,{area:`docket`,edge:`right`,label:`Resize queue`,size:Me.queue,min:200,max:P,onResize:Ie(`queue`),onDone:Le}),(0,K.jsxs)(`div`,{className:`main-panel`,children:[(0,K.jsxs)(`div`,{className:`bar top`,children:[(0,K.jsx)(`span`,{className:`bar-title`,title:F,children:F}),(0,K.jsx)(`div`,{className:`bar-actions`,children:(0,K.jsx)(`button`,{className:k?`on`:``,onClick:()=>Be(Ot),children:`⚙ Settings`})})]}),!k&&(0,K.jsx)(ft,{onOpen:()=>(ct(`tools`),Be(`settings`))}),(0,K.jsxs)(`main`,{className:`work`,style:Wt,children:[(0,K.jsx)(Ne,{tabs:qt,ctx:T.ctx||null,files:zt,active:T.tab,onActivate:(e,t)=>A({ctx:e,tab:t}),onClose:Ze,onFileGone:Qe,showFiles:at,nav:Gt,onSelect:Nt}),Ae.map(e=>(0,K.jsx)(`section`,{className:`shell`,"data-shell":e.key,hidden:!Oe||e.key!==Rt.key,children:(0,K.jsx)(vt,{spec:e.spec})},e.key)),Bt&&(0,K.jsx)(Un,{area:`files`,edge:`left`,label:`Resize files`,size:Me.files,min:140,max:P,onResize:Ie(`files`),onDone:Le}),Vt&&(0,K.jsx)(Un,{area:`shell`,edge:`top`,label:`Resize terminal`,size:Me.shell,min:80,max:Math.max(120,window.innerHeight-240),onResize:Ie(`shell`),onDone:Le}),Ee&&(0,K.jsx)(Un,{area:`chat`,edge:`right`,label:`Resize Claude panel`,size:Me.chat,min:280,max:P,onResize:Ie(`chat`),onDone:Le}),Ee&&(0,K.jsxs)(`section`,{className:`chat`,children:[It,(0,K.jsx)(`div`,{className:`chat-pane`,hidden:N.kind!==`orchestrator`,children:(0,K.jsx)(or,{})}),N.kind===`worker`&&Lt,N.kind===`task`&&(0,K.jsx)(`div`,{className:`chat-pane`,children:(0,K.jsx)(vt,{spec:{kind:`agent`,agent:N.agent},watch:v,onExit:()=>_({kind:`worker`,slug:N.slug})},`${N.agent}-${v}`)})]})]}),(0,K.jsxs)(`div`,{className:`bar bottom`,children:[(0,K.jsxs)(`div`,{className:`bar-actions`,children:[(0,K.jsx)(cr,{name:`Docket`,on:Se,onClick:Ce,icon:(0,K.jsx)(En,{})}),(0,K.jsx)(cr,{name:`Claude`,on:Ee,onClick:De,icon:(0,K.jsx)(Dn,{})})]}),(0,K.jsxs)(`div`,{className:`bar-actions`,children:[(0,K.jsx)(Pn,{update:xe}),(0,K.jsx)(cr,{name:`Files`,on:Bt,onClick:ot,disabled:D&&!j,icon:(0,K.jsx)(On,{})}),(0,K.jsx)(cr,{name:`Terminal`,on:Oe,onClick:ke,icon:(0,K.jsx)(kn,{})})]})]})]}),(0,K.jsx)(Nn,{update:xe})]})}var G,K,pr;function mr(){return(mr=e((()=>{G=f(),fe(),C(),Ue(),At(),Qe(),Ie(),vn(),wn(),yt(),at(),ut(),jn(),_t(),mt(),ht(),zn(),Hn(),Kn(),Yn(),o(),Le(),ot(),ar(),K=A(),pr={queue:300,files:240,chat:520,shell:220},fr.__docgenInfo={description:``,methods:[],displayName:`App`}})))()}async function q(){await hr(()=>J(ge(window.__shots)).toBe(!0),{timeout:15e3})}var J,Y,hr,X,gr,Z,_r,Q,$,vr,yr,br,xr,Sr,Cr,wr,Tr,Er,Dr,Or,kr,Ar,jr,Mr,Nr,Pr,Fr,Ir,Lr,Rr,zr,Br,Vr,Hr,Ur,Wr,Gr,Kr,qr,Jr,Yr,Xr,Zr,Qr,$r,ei;function ti(){return(ti=e((()=>{mr(),ne(),de(),fe(),{expect:J,userEvent:Y,waitFor:hr,within:X}=__STORYBOOK_MODULE_TEST__,gr={title:`Screens/App`,component:fr,parameters:{docs:{description:{component:`The whole app against the fake backend: what you see in Docket, with scripted Claude sessions.`}}}},Z=e=>({demo:e}),_r=()=>void ye(`items-changed`),Q={"docket.docket":`web-app`},$=`~/.docket/sessions/orchestrator`,vr=`web-app-00000000019c`,yr={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[k($),x()]}})},br=e=>{let t=s(e,`Bump vite`),n=s(e,`Dark mode`),r=s(e,`README`);return{"agent:dk-orchestrator":[k($),S(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),w(`docket - get_focus`),T(`docket: "web-app", item: null`),w(`docket - list_items`,`docket: "web-app", status: "triage"`),T(`2 items: #409 Dark mode for the settings pages, #405 Bump vite`),w(`docket - tag_item`,`docket: "web-app", slug: "${t}", tags: {"area": "deps"}`,e=>{_(e,t,{area:`deps`}),v(e,t,`todo`),_r()}),T(`Tagged #405 area=deps; status todo`),w(`docket - tag_item`,`docket: "web-app", slug: "${n}", tags: {"area": "ui", "review": "me"}`,e=>{_(e,n,{area:`ui`,review:`me`}),v(e,n,`todo`),_r()}),T(`Tagged #409 area=ui, review=me; status todo`),w(`docket - set_item_status`,`docket: "web-app", slug: "${r}", status: "done"`,e=>{v(e,r,`done`),_r()}),T(`#377 is done`),O(`Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done.`),x()]}},xr={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[k($),S(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),x()]}}),play:async()=>q()},Sr={parameters:Z({storage:Q,transcripts:br}),play:async({canvasElement:e})=>{await q();let t=X(e);await hr(()=>J(t.queryByText(`README: local setup is out of date`)).toBeNull())}},Cr={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[k($),S(`We don't review design-system PRs here any more. Remove that source.`),w(`docket - list_sources`,`docket: "web-app"`),T(`web-app (github, every 5m)
design-reviews (github, paused)`),D(`docket - delete_source`,`docket: "web-app", name: "design-reviews"`)]}}),play:async()=>q()},wr={parameters:Z({storage:{...Q,"docket.files":`1`},transcripts:e=>{let t=s(e,`Checkout`);return{"agent:dk-orchestrator":[k($),x()],[`chat:${t}`]:[k(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),S(`Review this PR. Anything missing before it merges?`),w(`Read`,`src/cart.ts`),T(`Read 4 lines`),O(`The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes.`),w(`docket - tag_item`,`tags: {"needs": "test"}`,e=>{_(e,t,{needs:`test`}),_r()}),T(`Tagged this item needs=test`),O("I tagged the item `needs=test`. Want me to write the test in the worktree?"),x()],[`shell:${t}`]:[se(`web-app/worktrees/${t.slice(-6)}`,`git log --oneline -3`,`a1f3c9e Restore the cart after re-login
7be21d0 Save the cart per user
5c0d4aa Merge main`),se(`web-app/worktrees/${t.slice(-6)}`)]}}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await hr(()=>J(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await Y.click(await t.findByRole(`button`,{name:/Sessions/})),J(await t.findByRole(`button`,{name:/Worker/})).toBeTruthy(),await q(),await t.findByText(`needs=test`)}},Tr={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[vr]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===vr&&!e.task?{...e,status:`blocked`,kind:`permission`,msg:`Bash(npm test -- cart)`}:e)},transcripts:e=>{let t=s(e,`Checkout`);return{"agent:dk-orchestrator":[k($),x()],[`chat:${t}`]:[k(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),w(`Edit`,`src/cart.ts`),T(`Updated src/cart.ts with 6 additions`),O(`Run the cart tests`),D(`Bash`,`npm test -- cart`)]}}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Needs you`),await t.findByText(`No, keep building sends them once Claude stops`),J(t.queryByRole(`button`,{name:/^Submit/})).toBeNull(),J(t.queryByRole(`button`,{name:`Answer`})).toBeNull(),await q()}},Er={parameters:Tr.parameters,play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),J(e.querySelector(`.needs-you`)?.textContent).toContain(`npm test`),await Y.click(await t.findByRole(`button`,{name:`Docket chat`})),await Y.click(await t.findByRole(`button`,{name:`Answer`})),await hr(()=>J(t.queryByRole(`button`,{name:`Answer`})).toBeNull()),await q()}},Dr={parameters:Z({storage:Q,state:e=>{let t=s(e,`Checkout`);e.agents.push({agent:`dk-${t}-build`,slug:t,task:`build`,status:`blocked`,kind:`permission`,msg:`Bash(gh api repos/acme/web-app/issues/412/timeline)`})},grids:e=>({[`agent:dk-${s(e,`Checkout`)}-build`]:{cols:200,rows:120}}),transcripts:e=>{let t=s(e,`Checkout`);return{"agent:dk-orchestrator":[k($),x()],[`agent:dk-${t}-build`]:[k(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),w(`Read`,`src/cart.ts`),T(Array.from({length:90},(e,t)=>`${String(t+1).padStart(3)}  // cart.ts line ${t+1}`).join(`
`)),O(`Look for existing PRs on the issue`),D(`Bash`,`gh api repos/acme/web-app/issues/412/timeline`)]}}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:/Sessions/})),await Y.click(await t.findByRole(`button`,{name:/build/})),await t.findByRole(`button`,{name:`build`}),await q();let n=()=>e.querySelector(`section.chat .term.watch`);await hr(()=>J(n().scrollTop).toBeGreaterThan(0))}},Or={parameters:Dr.parameters,play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:/Sessions/})),await Y.click(await t.findByRole(`button`,{name:/build/})),await Y.click(await t.findByRole(`button`,{name:`Type`})),await t.findByRole(`button`,{name:`Watch`}),await hr(()=>J(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await q()}},kr={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[vr]:`review`})},transcripts:e=>{let t=s(e,`Checkout`);return{"agent:dk-orchestrator":[k($),S(`Where is this one at? Ask it to add a test for the expired-token path.`),w(`docket - get_focus`),T(`docket: "web-app", item: "${t}" (Checkout: keep the cart when the session expires, in progress)`),w(`docket - message_item`,`docket: "web-app", slug: "${t}", text: "Add a test for the expired-token path."`),T(`sent: "${t}"`),O(`It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it.`),x()]}}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:`Docket chat`})),await q()}},Ar={parameters:Z({storage:Q}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Dark mode for the settings pages`)),await Y.click(await t.findByRole(`button`,{name:/Sessions/})),await t.findByRole(`button`,{name:`Open session`}),await t.findByRole(`button`,{name:`Open the session in the Claude panel`}),await t.findByRole(`button`,{name:`Submit brief`})}},jr={parameters:Z({state:e=>void(e.endPending=!0),storage:Q,transcripts:{"agent:dk-orchestrator":[k($),x()]}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:`End session`})),await t.findByText(`Ending the item's session…`),J(t.queryByRole(`button`,{name:/(re)?open session|end session|start over/i})).toBeNull()}},Mr={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[k($),x()]}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await hr(()=>J(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()),await Y.click(await t.findByRole(`button`,{name:`End session`})),await t.findByRole(`button`,{name:/(Re)?open session/i}),J(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()}},Nr={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[k($),x()]}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await Y.click(await t.findByRole(`button`,{name:`Start over`})),await t.findByRole(`button`,{name:`Submit brief`}),await hr(()=>J(t.queryByText(`Checkout keeps the cart across expired sessions`)).toBeNull()),J(t.queryByRole(`button`,{name:`Start over`})).toBeNull()}},Pr={parameters:Z({storage:Q}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByText(/Claude starts planning when you submit the brief/),await t.findByRole(`button`,{name:`Submit brief`})}},Fr={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[vr]:`brief`})},state:e=>{let t=e.flows[vr];Object.assign(t,{plan:null,planSeen:null,mode:null,doc:null,seen:null,accepted:!1}),t.brief=`${t.briefSubmitted??``}\n## Also\n\nShow a notice when the cart was restored, so people know why it's there.\n`}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Changed since you submitted it.`),await t.findByRole(`button`,{name:`Submit brief`}),(await t.findByText(/Show a notice when the cart was restored/)).scrollIntoView({block:`center`})}},Ir={parameters:Z({storage:{"docket.docket":`api`,"docket.views":JSON.stringify({"api-000000000058":`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Rate-limit the public search endpoint`)),await t.findByText(/is waiting for you/),await t.findByText(`Plan: rate-limit the public search endpoint`),await t.findByRole(`button`,{name:`Yes, auto-accept edits`})}},Lr={parameters:Ir.parameters,play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Rate-limit the public search endpoint`)),await Y.click(await t.findByRole(`button`,{name:`Reply`})),await Y.type(await t.findByPlaceholderText(`Reply…`),`Keep partner limits for a follow-up.`),await Y.click(await t.findByRole(`button`,{name:`Add`})),await t.findByText(`No, keep planning sends them`),await Y.click(await t.findByRole(`button`,{name:`Other ways to approve the plan`})),await t.findByRole(`menuitem`,{name:/Yes, manually approve edits/}),await t.findByRole(`menuitem`,{name:/No, keep planning/})}},Rr={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[vr]:`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/You approved the plan: Claude builds it and auto-accepts edits/)}},zr={parameters:Z({storage:Q}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await t.findByText(/Claude is building the plan/)}},Br={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[vr]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===vr?{...e,status:`idle`}:e),e.flows[vr].docEdited=!0}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/review what it built/),await Y.click(await t.findByRole(`button`,{name:`Other ways to finish the review`})),await t.findByRole(`menuitem`,{name:/No, keep building/})}},Vr={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[vr]:`review`})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:`History`})),await Y.click(await t.findByText(`Started the build notes`)),await t.findByRole(`button`,{name:`Restore this version`})}},Hr={parameters:Ir.parameters,play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Rate-limit the public search endpoint`)),await Y.click(await t.findByRole(`button`,{name:`History`})),await Y.click(await t.findByText(`Edited the plan`)),await t.findByRole(`button`,{name:`Restore this version`})}},Ur={parameters:Z({storage:Q}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`));let n=(await t.findByText(/I've gone with 7 days/)).closest(`.thread`);await Y.click(X(n).getByRole(`button`,{name:`Reply`})),await Y.type(X(n).getByPlaceholderText(`Reply…`),`14 days: people come back after a fortnight.`),await Y.click(X(n).getByRole(`button`,{name:`Add`})),await t.findByText(`2 unsent comments`)}},Wr={parameters:Z({storage:{...Q,"docket.files":`1`,"docket.openTabs":JSON.stringify([`settings`]),"docket.activeTab":`settings`},transcripts:{"agent:dk-orchestrator":[k($),x()]}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`agents`)),await Y.click(await t.findByText(`plan`)),await Y.click(await t.findByText(`AGENTS.md`));let n=e=>t.findByText((t,n)=>!!n?.classList.contains(`cm-line`)&&e.test(n.textContent??``));await n(/^description: Researches the item for its worker/),await n(/^disallowedTools: Edit, Write, NotebookEdit$/),await t.findByText(`settings.json`)}},Gr={parameters:Z({storage:Q,state:e=>{Object.assign(e.tools.find(e=>e.name===`hc`),{path:null,version:null,problem:`Not found on PATH`})},transcripts:{"agent:dk-orchestrator":[k($),x()]}}),play:async({canvasElement:e})=>{await X(e).findByRole(`alert`),await q()}},Kr={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[k($),S(`Write a source plugin for Linear issues assigned to me, and turn it on.`),w(`Write`,`~/.docket/source-plugins/linear/plugin.py`),T(`Wrote 64 lines`),O("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets `LINEAR_API_KEY`."),D(`docket - enable_plugin`,`source "linear", LINEAR_API_KEY`)]}}),play:async({canvasElement:e})=>{await Y.click(await X(e).findByText(`⚙ Settings`)),await q()}},qr={parameters:Z({storage:{...Q,"docket.openTabs":JSON.stringify([`docket:web-app`,`source:web-app:web-app`]),"docket.activeTab":`source:web-app:web-app`}})},Jr={parameters:Z({storage:{...Q,"docket.openTabs":JSON.stringify([`docket:web-app`,`workspace:design-system`]),"docket.activeTab":`workspace:design-system`}})},Yr={parameters:Z({state:e=>{e.items=[],e.dockets=[],e.sources=[]},transcripts:{"agent:dk-orchestrator":[k($),S(`Make a docket for the web app.`),w(`docket - create_docket`,`name: "web-app"`,e=>{e.dockets.push({name:`web-app`}),ye(`dockets-changed`)}),T(`Made docket "web-app"`),O("Docket `web-app` is ready. Want me to add a source, such as the repo's GitHub PRs?"),x()]}}),play:async()=>q()},Xr={parameters:Z({state:e=>{e.update={state:`available`,commit:`9f1c2ab`,count:7,titles:[`Show why a session needs you, and Answer the one that's waiting`,`Plan in Claude's plan mode`,`Track an item as Brief, Plan, Review`,`Show the worker plan as a graph`,`Make the worker plan data`]}},storage:Q,transcripts:{"agent:dk-orchestrator":[k($),x()]}})},Zr={...Xr,play:async({canvasElement:e})=>{let t=await X(e).findByRole(`status`,{name:`Update available`});await Y.click(X(t).getByRole(`button`,{name:`Update`})),await X(e).findByRole(`status`,{name:`Updating Docket`})}},Qr={...Xr,play:async({canvasElement:e})=>{await Y.click(await X(e).findByRole(`button`,{name:`Later`})),await X(e).findByRole(`button`,{name:`Update`})}},$r={parameters:Z({state:e=>{e.update={state:`failed`,commit:`9f1c2ab`,message:"==> Building the app\nerror[E0425]: cannot find value `stor` in this scope\n  --> src/app.rs:228:5\nerror: could not compile `docket` (lib) due to 1 previous error",log:`/Users/me/Library/Application Support/dev.docket.app/update.log`}},storage:Q,transcripts:{"agent:dk-orchestrator":[k($),x()]}})},ei=`DocketOverview.OrchestratorTriageBefore.OrchestratorTriageAfter.DeleteSourceApproval.ItemSession.ItemSessionDialog.ItemAnswer.ItemOldSession.ItemOldSessionType.OrchestratorOnItem.ItemNoSession.ItemEndingSession.ItemEndSession.ItemStartOver.ItemNotStarted.ItemBriefChanged.ItemPlan.ItemPlanApprovals.ItemPlanRunning.ItemDoc.ItemReview.ItemDocHistory.ItemPlanHistory.ItemFlowThreads.AgentFiles.SetupNeeded.Settings.SourcePage.WorkspaceError.Empty.UpdateAvailable.Updating.UpdateFolded.UpdateFailed`.split(`.`),yr.parameters={...yr.parameters,docs:{...yr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...yr.parameters?.docs?.source},description:{story:`A docket with nothing playing yet: the orchestrator, the app-wide chat, has just started.`,...yr.parameters?.docs?.description}}},xr.parameters={...xr.parameters,docs:{...xr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...xr.parameters?.docs?.source},description:{story:`Before: the orchestrator is asked to triage the docket shown.`,...xr.parameters?.docs?.description}}},Sr.parameters={...Sr.parameters,docs:{...Sr.parameters?.docs,source:{originalSource:`{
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
}`,...Sr.parameters?.docs?.source},description:{story:`After: it asked what's shown, tagged the PRs and closed the issue through Docket's MCP server; the
queue followed.`,...Sr.parameters?.docs?.description}}},Cr.parameters={...Cr.parameters,docs:{...Cr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("We don't review design-system PRs here any more. Remove that source."), toolCall("docket - list_sources", 'docket: "web-app"'), result("web-app (github, every 5m)\\ndesign-reviews (github, paused)"), approval("docket - delete_source", 'docket: "web-app", name: "design-reviews"')]
    }
  }),
  play: async () => transcriptsDone()
}`,...Cr.parameters?.docs?.source},description:{story:"The orchestrator asks before removing a source (`delete_source` needs approval).",...Cr.parameters?.docs?.description}}},wr.parameters={...wr.parameters,docs:{...wr.parameters?.docs,source:{originalSource:`{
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
}`,...wr.parameters?.docs?.source},description:{story:`Selecting an item shows its worker in the Claude panel, a chat about the item (here tagging its
own item); the breadcrumb goes back to Docket. Sessions in the panel header lists the item's sessions.`,...wr.parameters?.docs?.description}}},Tr.parameters={...Tr.parameters,docs:{...Tr.parameters?.docs,source:{originalSource:`{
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
}`,...Tr.parameters?.docs?.source},description:{story:`Claude, building, waits on a tool-use dialog in the item's own session: the header says why, and
the panel shows the session, ready to answer. A comment you added meanwhile stays queued:
"No, keep building" sends it once Claude stops.`,...Tr.parameters?.docs?.description}}},Er.parameters={...Er.parameters,docs:{...Er.parameters?.docs,source:{originalSource:`{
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
}`,...Er.parameters?.docs?.source},description:{story:`The same session while you're in the Docket chat: the item's row says "needs you" and why, and
the item's Answer brings its session back to the panel, to answer the dialog.`,...Er.parameters?.docs?.description}}},Dr.parameters={...Dr.parameters,docs:{...Dr.parameters?.docs,source:{originalSource:`{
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
}`,...Dr.parameters?.docs?.source},description:{story:"A session from before an item had one session (`-plan`, `-build`), still listed under the item's\nSessions until you end the item. Picked, the panel shows it read-only (Docket › item › build). Its\ngrid is much taller than the panel (a big terminal drove it last); the view follows Claude's\ncursor, so the question shows.",...Dr.parameters?.docs?.description}}},Or.parameters={...Or.parameters,docs:{...Or.parameters?.docs,source:{originalSource:`{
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
}`,...Or.parameters?.docs?.source},description:{story:`The same old session typed into, to answer its dialog: Type swaps herdr-core's read-only observer
for the terminal. Watch switches back.`,...Or.parameters?.docs?.description}}},kr.parameters={...kr.parameters,docs:{...kr.parameters?.docs,source:{originalSource:`{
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
}`,...kr.parameters?.docs?.source},description:{story:`On an item, Docket in the breadcrumb goes back to the orchestrator, which knows which item "this"
is and passes the item's worker a message.`,...kr.parameters?.docs?.description}}},Ar.parameters={...Ar.parameters,docs:{...Ar.parameters?.docs,source:{originalSource:`{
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
}`,...Ar.parameters?.docs?.source},description:{story:`An item not started yet, its Sessions menu open: no sessions yet. Submit the brief in the tab, or
open the worker in the panel first.`,...Ar.parameters?.docs?.description}}},jr.parameters={...jr.parameters,docs:{...jr.parameters?.docs,source:{originalSource:`{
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
}`,...jr.parameters?.docs?.source},description:{story:`While a session is ending (deleting its folders takes a while), the panel says so and offers
nothing for it: no Open, End session or Start over.`,...jr.parameters?.docs?.description}}},Mr.parameters={...Mr.parameters,docs:{...Mr.parameters?.docs,source:{originalSource:`{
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
}`,...Mr.parameters?.docs?.source},description:{story:`Ending a started item's session keeps the item where it was: no Submit brief again, and Open
session picks it up.`,...Mr.parameters?.docs?.description}}},Nr.parameters={...Nr.parameters,docs:{...Nr.parameters?.docs,source:{originalSource:`{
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
}`,...Nr.parameters?.docs?.source},description:{story:`Start over: the worker's doc, notes and threads go after the confirm, and the brief, with Submit
brief, comes back.`,...Nr.parameters?.docs?.description}}},Pr.parameters={...Pr.parameters,docs:{...Pr.parameters?.docs,source:{originalSource:`{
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
}`,...Pr.parameters?.docs?.source},description:{story:`The item tab before any work: the brief, started from the PR's description, with Edit and
Submit brief, which starts the item's worker.`,...Pr.parameters?.docs?.description}}},Fr.parameters={...Fr.parameters,docs:{...Fr.parameters?.docs,source:{originalSource:`{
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
}`,...Fr.parameters?.docs?.source},description:{story:`The brief of an item Claude is still planning, edited since it was submitted: the change is
marked, and Submit brief sends the session only that. Once there's a plan, the brief is read-only.`,...Fr.parameters?.docs?.description}}},Ir.parameters={...Ir.parameters,docs:{...Ir.parameters?.docs,source:{originalSource:`{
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
}`,...Ir.parameters?.docs?.source},description:{story:`The plan, waiting for you: what Claude presented in plan mode, with its new line marked and your
thread on it. The main button, "Yes, auto-accept edits", approves it with Claude's first choice; Review stays locked until you do.`,...Ir.parameters?.docs?.description}}},Lr.parameters={...Lr.parameters,docs:{...Lr.parameters?.docs,source:{originalSource:`{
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
}`,...Lr.parameters?.docs?.source},description:{story:`The approve button's other choices: Claude Code's own plan approval options, in its words. With
an unsent reply on the plan, "No, keep planning" sends it, in place of the comments' Submit.`,...Lr.parameters?.docs?.description}}},Rr.parameters={...Rr.parameters,docs:{...Rr.parameters?.docs,source:{originalSource:`{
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
}`,...Rr.parameters?.docs?.source},description:{story:`An approved plan: Claude builds it in the mode you chose, and Review is open.`,...Rr.parameters?.docs?.description}}},zr.parameters={...zr.parameters,docs:{...zr.parameters?.docs,source:{originalSource:`{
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
}`,...zr.parameters?.docs?.source},description:{story:`Building: Plan is done and Review is current, "Building" while Claude works. The item doc shows
what was built so far, new since you looked, and a question waiting.`,...zr.parameters?.docs?.description}}},Br.parameters={...Br.parameters,docs:{...Br.parameters?.docs,source:{originalSource:`{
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
}`,...Br.parameters?.docs?.source},description:{story:`Claude stopped building: what it built waits for you. Accept it, or comment on it or edit it and
keep building; "No, keep building" sends your edits and comments.`,...Br.parameters?.docs?.description}}},Vr.parameters={...Vr.parameters,docs:{...Vr.parameters?.docs,source:{originalSource:`{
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
}`,...Vr.parameters?.docs?.source},description:{story:`The item doc's history, from History on the Review step: every version with who made it; an older
one shown against the current doc, ready to restore as a new version.`,...Vr.parameters?.docs?.description}}},Hr.parameters={...Hr.parameters,docs:{...Hr.parameters?.docs,source:{originalSource:`{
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
}`,...Hr.parameters?.docs?.source},description:{story:`The plan doc has its own history: each version Claude wrote or you edited, shown against the
current plan, ready to restore.`,...Hr.parameters?.docs?.description}}},Ur.parameters={...Ur.parameters,docs:{...Ur.parameters?.docs,source:{originalSource:`{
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
}`,...Ur.parameters?.docs?.source},description:{story:`Threads beside the item doc in every state; replying to Claude's question queues it until "No,
keep building" sends it, once Claude stops.`,...Ur.parameters?.docs?.description}}},Wr.parameters={...Wr.parameters,docs:{...Wr.parameters?.docs,source:{originalSource:`{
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
}`,...Wr.parameters?.docs?.source},description:{story:`An agent, open from the file tree to edit: a Claude Code subagent file, with Claude settings beside it.`,...Wr.parameters?.docs?.description}}},Gr.parameters={...Gr.parameters,docs:{...Gr.parameters?.docs,source:{originalSource:`{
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
}`,...Gr.parameters?.docs?.source},description:{story:`hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings.`,...Gr.parameters?.docs?.description}}},Kr.parameters={...Kr.parameters,docs:{...Kr.parameters?.docs,source:{originalSource:`{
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
}`,...Kr.parameters?.docs?.source},description:{story:`Settings, with the orchestrator still in the panel: it wrote a plugin and asks before enabling it.`,...Kr.parameters?.docs?.description}}},qr.parameters={...qr.parameters,docs:{...qr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "source:web-app:web-app"]),
      "docket.activeTab": "source:web-app:web-app"
    }
  })
}`,...qr.parameters?.docs?.source},description:{story:`A source's page, with its sync status.`,...qr.parameters?.docs?.description}}},Jr.parameters={...Jr.parameters,docs:{...Jr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "workspace:design-system"]),
      "docket.activeTab": "workspace:design-system"
    }
  })
}`,...Jr.parameters?.docs?.source},description:{story:`A workspace that failed to set up, with its error and Retry.`,...Jr.parameters?.docs?.description}}},Yr.parameters={...Yr.parameters,docs:{...Yr.parameters?.docs,source:{originalSource:`{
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
}`,...Yr.parameters?.docs?.source},description:{story:`No dockets yet: the first-run state. The orchestrator is already there to make the first one.`,...Yr.parameters?.docs?.description}}},Xr.parameters={...Xr.parameters,docs:{...Xr.parameters?.docs,source:{originalSource:`{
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
}`,...Xr.parameters?.docs?.source},description:{story:"Something landed on `main`: the popup that offers it.",...Xr.parameters?.docs?.description}}},Zr.parameters={...Zr.parameters,docs:{...Zr.parameters?.docs,source:{originalSource:`{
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
}`,...Zr.parameters?.docs?.source},description:{story:`The update is building, after a click on Update.`,...Zr.parameters?.docs?.description}}},Qr.parameters={...Qr.parameters,docs:{...Qr.parameters?.docs,source:{originalSource:`{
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
}`,...Qr.parameters?.docs?.source},description:{story:`Later folds the popup into a button in the bottom bar.`,...Qr.parameters?.docs?.description}}},$r.parameters={...$r.parameters,docs:{...$r.parameters?.docs,source:{originalSource:`{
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
}`,...$r.parameters?.docs?.source},description:{story:`The new commit didn't build; the app you had keeps running.`,...$r.parameters?.docs?.description}}}})))()}ti();export{Wr as AgentFiles,Cr as DeleteSourceApproval,yr as DocketOverview,Yr as Empty,Er as ItemAnswer,Fr as ItemBriefChanged,zr as ItemDoc,Vr as ItemDocHistory,Mr as ItemEndSession,jr as ItemEndingSession,Ur as ItemFlowThreads,Ar as ItemNoSession,Pr as ItemNotStarted,Dr as ItemOldSession,Or as ItemOldSessionType,Ir as ItemPlan,Lr as ItemPlanApprovals,Hr as ItemPlanHistory,Rr as ItemPlanRunning,Br as ItemReview,wr as ItemSession,Tr as ItemSessionDialog,Nr as ItemStartOver,kr as OrchestratorOnItem,Sr as OrchestratorTriageAfter,xr as OrchestratorTriageBefore,Kr as Settings,Gr as SetupNeeded,qr as SourcePage,Xr as UpdateAvailable,$r as UpdateFailed,Qr as UpdateFolded,Zr as Updating,Jr as WorkspaceError,ei as __namedExportsOrder,gr as default};