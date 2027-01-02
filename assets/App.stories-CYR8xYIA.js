import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{A as t,B as n,C as r,D as i,E as a,F as o,G as s,J as c,K as l,L as u,Lt as d,M as f,N as p,O as m,P as ee,Q as h,S as g,T as _,U as v,V as te,W as y,Y as ne,_ as re,a as b,at as x,b as ie,c as S,d as C,et as w,f as ae,g as oe,h as se,i as ce,it as le,j as ue,k as de,l as T,m as fe,n as pe,nt as me,o as E,p as he,q as ge,r as _e,rt as D,s as O,tt as ve,u as k,v as A,w as ye,x as be,y as j}from"./iframe-Dl8iqc--.js";import{a as xe,c as Se,d as Ce,f as we,i as Te,l as Ee,m as De,n as Oe,o as ke,p as Ae,r as je,s as Me,u as Ne}from"./Viewer-CsqTnhgI.js";import{t as M}from"./jsx-runtime-DclU3Yl9.js";import{A as Pe,C as Fe,D as Ie,E as Le,M as Re,N as ze,O as Be,S as Ve,T as He,_ as Ue,a as We,b as Ge,c as Ke,d as qe,f as Je,g as Ye,h as Xe,i as Ze,j as Qe,k as $e,l as et,m as tt,n as nt,o as rt,p as it,r as at,s as ot,t as st,u as ct,v as lt,w as ut,x as dt,y as ft}from"./Queue-97L86C3v.js";import{i as pt,r as mt}from"./code-BwTlASdP.js";import{o as ht,s as gt}from"./PluginReview-ARfczDVB.js";import{n as N,r as _t,t as vt}from"./dist-js-Bad-30Fy.js";import{n as yt,t as bt}from"./CodePanel-BnX4Ep_l.js";import{_ as xt,a as St,b as Ct,c as wt,d as Tt,f as Et,g as Dt,h as Ot,i as kt,l as At,m as jt,n as Mt,o as Nt,p as Pt,r as Ft,s as It,t as Lt,u as Rt,v as zt,y as Bt}from"./Home-BVBfulk3.js";function Vt(e,t){let n=e===``?[]:e.split(`
`),r=t.split(`
`),i=0;for(;i<n.length&&i<r.length&&n[i]===r[i];)i++;let a=n.length,o=r.length;for(;a>i&&o>i&&n[a-1]===r[o-1];)a--,o--;let s=new Set,c=a-i,l=o-i;if(l===0)return s;if(c===0||c*l>Ht){for(let e=i;e<o;e++)s.add(e);return s}let u=Array.from({length:c+1},()=>new Uint32Array(l+1));for(let e=c-1;e>=0;e--)for(let t=l-1;t>=0;t--)u[e][t]=n[i+e]===r[i+t]?u[e+1][t+1]+1:Math.max(u[e+1][t],u[e][t+1]);let d=0,f=0;for(;f<l;)d<c&&n[i+d]===r[i+f]?(d++,f++):d<c&&u[d+1][f]>=u[d][f+1]?d++:(s.add(i+f),f++);return s}var Ht;function Ut(){return(Ut=e((()=>{Ht=4e6})))()}function Wt(e){let{slug:t,flow:n}=e,r=n.brief??``,i=(0,Gt.useRef)(null),[a,o]=(0,Gt.useState)(null),[s,c]=(0,Gt.useState)(!1),[l,u]=(0,Gt.useState)(null),d=ke(u),f=(0,Gt.useMemo)(()=>De(r),[r]),p=(0,Gt.useMemo)(()=>n.briefSubmitted===null?new Set:Vt(n.briefSubmitted,r),[n.briefSubmitted,r]);(0,Gt.useLayoutEffect)(()=>{if(i.current)for(let e of Array.from(i.current.querySelectorAll(`[data-line]`))){let t=Number(e.dataset.line),n=Number(e.dataset.lineEnd),r=!1;for(let e=t;e<n;e++)p.has(e)&&(r=!0);e.classList.toggle(`changed`,r)}},[f,p,a===null]);let m=async t=>{c(!0),u(null);try{await t(),o(null),e.onChanged()}catch(e){u(String(e))}finally{c(!1)}},ee=()=>a===null?Promise.resolve():m(()=>h.saveBrief(t,a)),g=()=>m(()=>h.submitBrief(t,a??r).then(()=>e.onSubmitted?.())),_=ue(n,`brief`),v=j(n),te=a===null?A(n)||!v:a!==n.briefSubmitted,y=_?`Claude planned from this brief. It's read-only now: Start over to change it.`:v?A(n)?`Changed since you submitted it.`:`Submitted to Claude.`:`Not submitted: Claude starts planning when you submit the brief.`,ne=a===null?null:{path:`brief.md`,label:`brief.md`,content:a,saved:r,readOnly:!1,diskChanged:null,problem:null};return(0,P.jsxs)(`div`,{className:`doc-pane brief-pane`,children:[(0,P.jsxs)(`div`,{className:`doc-tools`,children:[(0,P.jsx)(`span`,{className:`muted`,children:y}),l&&(0,P.jsx)(`span`,{className:`error`,children:l}),_?null:a===null?(0,P.jsx)(`button`,{onClick:()=>o(r),title:`Edit the brief's Markdown; saving makes a new version`,children:`Edit`}):(0,P.jsxs)(P.Fragment,{children:[(0,P.jsx)(`button`,{onClick:ee,disabled:s||a===r,children:`Save`}),(0,P.jsx)(`button`,{onClick:()=>o(null),disabled:s,children:`Cancel`})]}),!_&&(0,P.jsx)(`button`,{className:`primary`,onClick:g,disabled:s||!te||!(a??r).trim(),title:v?`Send Claude what changed in the brief since you last submitted it`:`Start the item's Claude session with this brief: it plans the work in plan mode for you to approve`,children:s?`Submitting…`:`Submit brief`})]}),ne?(0,P.jsx)(Me,{tab:ne,onEdit:o,onSave:ee,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):(0,P.jsx)(`div`,{className:`doc`,ref:i,dangerouslySetInnerHTML:{__html:f},onClick:d})]})}var Gt,P;function Kt(){return(Kt=e((()=>{Gt=d(),Ae(),Ut(),g(),w(),Se(),xe(),P=M(),Wt.__docgenInfo={description:``,methods:[],displayName:`BriefPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was saved or submitted: read the flow again.`},onSubmitted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was submitted: Claude plans next.`}}}})))()}function F(e){for(let t of Array.from(e.querySelectorAll(Xt))){let e=t.parentNode;for(;t.firstChild;)e.insertBefore(t.firstChild,t);e.removeChild(t),e.normalize()}}function qt(e){let t=[],n=``,r=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);for(let e=r.nextNode();e;e=r.nextNode()){let r=e,i=[],a=r.data;for(let e=0;e<a.length;e++)/\s/.test(a[e])||(i.push(e),n+=a[e]);t.push({node:r,chars:i})}return{nodes:t,flat:n}}function Jt(e,t,n,r){let i=r.replace(/\s+/g,``);for(let t of Array.from(e.querySelectorAll(`h1,h2,h3,h4,h5,h6`))){if((t.textContent??``).replace(/\s+/g,``)!==i)continue;let e=0;for(let{node:r,chars:i}of n){if(t.contains(r))return e;e+=i.length}}return t.indexOf(i)}function Yt(e,t){F(e);let n=new Set;for(let r of t){let{nodes:t,flat:i}=qt(e),a=r.quote.replace(/\s+/g,``);if(!a){n.add(r.id);continue}let o=r.heading?Math.max(0,Jt(e,i,t,r.heading)):0,s=i.indexOf(a,o);if(s<0&&(s=i.indexOf(a)),s<0){n.add(r.id);continue}let c=s+a.length,l=[],u=0;for(let{node:e,chars:n}of t){let t=Math.max(s,u),r=Math.min(c,u+n.length);t<r&&l.push({node:e,start:n[t-u],stop:n[r-u-1]+1}),u+=n.length}for(let{node:e,start:t,stop:n}of l.reverse()){let i=document.createRange();i.setStart(e,t),i.setEnd(e,n);let a=document.createElement(`mark`);a.className=`anchor`,a.dataset.thread=r.id,i.surroundContents(a)}}return n}var Xt;function Zt(){return(Zt=e((()=>{Xt=`mark.anchor`})))()}function Qt(e){let{slug:t,threads:n}=e,[r,i]=(0,tn.useState)(null),a=async e=>{try{return i(null),await e(),!0}catch(e){return i(String(e)),!1}},o=n.filter(e=>!e.resolved),s=n.filter(e=>e.resolved),c=e=>e.messages[e.messages.length-1],l=o.filter(e=>c(e)?.author===`you`&&c(e)?.state!==`queued`),u=l.some(e=>c(e)?.state===`submitted`),d=`item's session`;return(0,I.jsxs)(`aside`,{className:`threads`,"aria-label":`Comments`,children:[e.queued>0&&!e.readOnly&&(0,I.jsxs)(`div`,{className:`submit-bar`,children:[(0,I.jsxs)(`span`,{children:[e.queued,` unsent `,e.queued===1?`comment`:`comments`]}),(0,I.jsx)(`span`,{className:`muted`,children:e.sentBy})]}),l.length>0&&(0,I.jsxs)(`div`,{className:`awaiting`,role:`status`,children:[(0,I.jsx)(`span`,{className:`dot busy pulse`}),(0,I.jsx)(`span`,{children:u?`Sending ${l.length===1?`your comment`:`${l.length} comments`} to the ${d}…`:`The ${d} has ${l.length===1?`your comment`:`${l.length} comments`}; waiting for ${l.length===1?`its reply`:`replies`}.`})]}),r&&(0,I.jsx)(`div`,{className:`error`,children:r}),e.draft&&(0,I.jsx)(en,{quote:e.draft.quote,placeholder:`Comment on this passage…`,onCancel:e.onDraftDone,onSend:async n=>{await a(()=>h.addComment(t,{doc:e.doc??`doc.md`,quote:e.draft.quote,heading:e.draft.heading,body:n}))&&e.onDraftDone()}}),!n.length&&!e.draft&&(0,I.jsx)(`p`,{className:`muted threads-empty`,children:e.readOnly?`No comments.`:`Select text in the doc to comment on it.`}),[...o,...s].map(n=>(0,I.jsx)($t,{thread:n,missing:e.missing.has(n.id),active:e.active===n.id,onActive:()=>e.onActive(n.id),onDeactivate:()=>e.active===n.id&&e.onActive(null),run:a,slug:t,readOnly:e.readOnly},n.id))]})}function $t(e){let{thread:t,slug:n,run:r}=e,[i,a]=(0,tn.useState)(!1),[o,s]=(0,tn.useState)(!t.resolved),{onDeactivate:c}=e;(0,tn.useEffect)(()=>{s(!t.resolved),t.resolved&&c()},[t.resolved]);let l=(0,tn.useRef)(null);(0,tn.useEffect)(()=>{e.active&&l.current?.scrollIntoView?.({block:`nearest`})},[e.active]);let u=t.messages[t.messages.length-1],d=t.kind===`question`?`Accept pick`:u?.author===`claude`?`Accept`:`Resolve`;return t.resolved&&!o?(0,I.jsx)(`div`,{className:`thread resolved`,ref:l,children:(0,I.jsxs)(`button`,{className:`link`,title:`Show the thread and its passage`,onClick:()=>{s(!0),e.onActive()},children:[`✓ Resolved: “`,t.quote.slice(0,60),t.quote.length>60?`…`:``,`”`]})}):(0,I.jsxs)(`div`,{className:`thread ${e.active?`active`:``} ${t.kind}`,ref:l,onClick:e.onActive,"data-thread":t.id,children:[(0,I.jsxs)(`div`,{className:`thread-quote`,children:[t.kind===`question`&&(0,I.jsx)(`span`,{className:`badge warn`,children:`Question`}),e.missing&&(0,I.jsx)(`span`,{className:`badge`,title:`The text this thread was on has been rewritten`,children:`text changed`}),(0,I.jsx)(`blockquote`,{children:t.quote})]}),t.pick&&(0,I.jsxs)(`div`,{className:`pick`,children:[(0,I.jsx)(`strong`,{children:`Claude would pick:`}),` `,t.pick]}),t.messages.map(e=>(0,I.jsxs)(`div`,{className:`msg ${e.author} ${e.state}`,children:[(0,I.jsx)(`span`,{className:`who`,children:e.author===`you`?`You`:`Claude`}),(0,I.jsx)(`span`,{className:`body`,children:e.body}),e.state===`queued`&&(0,I.jsxs)(`span`,{className:`draft-tag`,children:[`unsent`,(0,I.jsx)(`button`,{className:`link`,onClick:()=>r(()=>h.discardComment(n,e.id)),"aria-label":`Discard`,children:`×`})]}),e.state===`submitted`&&(0,I.jsx)(`span`,{className:`draft-tag`,children:`sending…`}),e.state===`delivered`&&e.author===`you`&&e===u&&!t.resolved&&(0,I.jsx)(`span`,{className:`draft-tag`,children:`delivered · waiting for Claude`})]},e.id)),t.readonly||e.readOnly?(0,I.jsx)(`p`,{className:`muted small`,children:e.readOnly?`Read-only.`:`Read-only: this thread was on the plan when it locked.`}):i?(0,I.jsx)(en,{placeholder:t.resolved?`Reply to reopen…`:`Reply…`,onCancel:()=>a(!1),onSend:async e=>{await r(()=>h.replyComment(n,t.id,e))&&a(!1)}}):(0,I.jsxs)(`div`,{className:`thread-actions`,children:[me(t)&&(0,I.jsx)(`button`,{onClick:()=>r(()=>h.resolveThread(n,t.id)),title:t.kind===`question`?`Go with Claude's pick`:`Close this thread`,children:d}),(0,I.jsx)(`button`,{onClick:()=>a(!0),children:t.resolved?`Reopen`:`Reply`}),t.resolved&&(0,I.jsx)(`button`,{className:`link`,onClick:e=>{e.stopPropagation(),s(!1),c()},children:`Collapse`})]})]})}function en(e){let[t,n]=(0,tn.useState)(``);return(0,I.jsxs)(`div`,{className:`composer`,onClick:e=>e.stopPropagation(),children:[e.quote&&(0,I.jsx)(`blockquote`,{children:e.quote}),(0,I.jsx)(`textarea`,{autoFocus:!0,value:t,placeholder:e.placeholder,onChange:e=>n(e.target.value),onKeyDown:n=>{n.key===`Enter`&&(n.metaKey||n.ctrlKey)&&t.trim()&&e.onSend(t.trim()),n.key===`Escape`&&e.onCancel()}}),(0,I.jsxs)(`div`,{className:`composer-actions`,children:[(0,I.jsx)(`span`,{className:`muted small`,children:`Queued until you submit`}),(0,I.jsx)(`button`,{onClick:e.onCancel,children:`Cancel`}),(0,I.jsx)(`button`,{className:`primary`,disabled:!t.trim(),onClick:()=>e.onSend(t.trim()),children:`Add`})]})]})}var tn,I;function nn(){return(nn=e((()=>{tn=d(),w(),I=M(),Qt.__docgenInfo={description:`A doc's comment threads (the item doc's or the plan's), beside it. Your comments and replies queue, and the step's
decision button sends them (No, keep planning or No, keep building: one way to send), so there's no Submit here.
Claude always replies; only you resolve, and accepting Claude's answer or pick is the same, and tells the session.`,methods:[],displayName:`Threads`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`The doc new threads go on.`},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:``},missing:{required:!0,tsType:{name:`Set`,elements:[{name:`string`}],raw:`Set<string>`},description:`Threads whose quoted text is no longer in the doc.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:`What sends your unsent messages, e.g. "No, keep building sends them".`},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc's threads can't take replies any more (a step you've passed).`},draft:{required:!0,tsType:{name:`union`,raw:`Draft | null`,elements:[{name:`Draft`},{name:`null`}]},description:``},onDraftDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},active:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onActive:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(id: string | null) => void`,signature:{arguments:[{type:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},name:`id`}],return:{name:`void`}}},description:``}}}})))()}function rn(e){let{slug:t,text:n}=e,r=e.doc??`doc.md`,i=(0,L.useRef)(null),[a,o]=(0,L.useState)(null),[s,c]=(0,L.useState)(null),l=ke(c),u=(0,L.useMemo)(()=>De(n??``),[n]),[d,f]=(0,L.useState)(e.seen),p=(0,L.useMemo)(()=>d===null||n===null?new Set:Vt(d,n),[d,n]),m=e.authors.includes(`you`)&&e.authors.includes(`claude`),[ee,g]=(0,L.useState)(null),[_,v]=(0,L.useState)(null),[te,y]=(0,L.useState)(new Set),ne=e.threads.filter(e=>!e.resolved||e.id===_),re=JSON.stringify(ne.map(e=>[e.id,e.quote,e.heading]));(0,L.useLayoutEffect)(()=>{if(!i.current)return;an(i.current,p,m?e.authors:[]);let t=Yt(i.current,ne);for(let e of Array.from(i.current.querySelectorAll(`mark.anchor`)))e.classList.toggle(`active`,e.dataset.thread===_);y(e=>[...e].sort().join()===[...t].sort().join()?e:t)},[u,re,_,a===null,p,m,e.authors.join()]),(0,L.useEffect)(()=>{n!==null&&h.markSeen(t,r).catch(()=>{})},[t,r,n]),(0,L.useEffect)(()=>()=>void h.markSeen(t,r).catch(()=>{}),[t,r]);let b=async()=>{if(a!==null)try{await h.saveDoc(t,a,r),o(null),c(null)}catch(e){c(String(e))}},x=a===null?null:{path:r,label:r,content:a,saved:n??``,readOnly:!1,diskChanged:null,problem:null};return(0,R.jsxs)(`div`,{className:`doc-pane with-threads`,children:[(0,R.jsxs)(`div`,{className:`doc-main ${e.after?`scrolls`:``}`,children:[(0,R.jsxs)(`div`,{className:`doc-tools`,children:[p.size>0&&a===null&&(0,R.jsx)(`button`,{onClick:()=>f(n),title:`Clear the highlights on what changed since you last looked`,children:`Mark read`}),s&&(0,R.jsx)(`span`,{className:`error`,children:s}),e.readOnly&&(0,R.jsx)(`span`,{className:`muted`,children:e.readOnly}),a===null&&!e.readOnly&&(0,R.jsx)(`button`,{onClick:()=>o(n??``),title:`Edit the doc's Markdown; saving makes a new version`,children:n===null?`Write it`:`Edit`}),a!==null&&(0,R.jsxs)(R.Fragment,{children:[(0,R.jsx)(`button`,{className:`primary`,onClick:b,disabled:a===(n??``),children:`Save`}),(0,R.jsx)(`button`,{onClick:()=>o(null),children:`Cancel`})]})]}),x?(0,R.jsx)(Me,{tab:x,onEdit:o,onSave:b,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):n===null?(0,R.jsx)(`div`,{className:`doc-empty muted`,children:e.empty}):(0,R.jsx)(`div`,{className:`doc`,ref:i,dangerouslySetInnerHTML:{__html:u},onClick:e=>{let t=e.target.closest(`mark.anchor`);t?.dataset.thread&&v(t.dataset.thread),l(e)},onMouseUp:()=>{if(e.readOnly)return;let t=i.current&&we(i.current,r);t&&g({quote:t.text,heading:t.heading??null})}}),a===null&&e.after]}),n!==null&&(0,R.jsx)(Qt,{slug:t,doc:r,threads:e.threads,missing:te,queued:e.queued,sentBy:e.sentBy,readOnly:e.readOnly,draft:ee,onDraftDone:()=>{g(null),window.getSelection()?.removeAllRanges()},active:_,onActive:v})]})}function an(e,t,n){for(let r of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(r.dataset.line),i=Number(r.dataset.lineEnd),a=Array.from(r.querySelectorAll(`[data-line]`)).map(e=>[Number(e.dataset.line),Number(e.dataset.lineEnd)]),o=!1,s=!1;for(let r=e;r<i;r++)a.some(([e,t])=>r>=e&&r<t)||(t.has(r)&&(o=!0),n[r]===`claude`&&(s=!0));r.classList.toggle(`changed`,o),r.classList.toggle(`by-claude`,s)}}var L,R;function on(){return(on=e((()=>{L=d(),Ae(),Ut(),Ce(),w(),Zt(),nn(),Se(),xe(),R=M(),rn.__docgenInfo={description:`The item doc, or the plan (\`doc\`): rendered Markdown, with an Edit toggle (CodeMirror on the source, saved through Docket
as a version by you). Showing it marks it seen, and so does leaving it.

Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
the doc too, Claude's blocks have a bar.`,methods:[],displayName:`DocPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`Which doc: the item doc (the default) or the plan.`},after:{required:!1,tsType:{name:`ReactNode`},description:`Shown under the doc, in the same scroll (the plan's worker tasks).`},text:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},empty:{required:!0,tsType:{name:`string`},description:`Shown while there's no doc yet.`},seen:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`The text when you last looked (none: you haven't, so nothing is marked new).`},authors:{required:!0,tsType:{name:`Array`,elements:[{name:`union`,raw:`"you" | "claude"`,elements:[{name:`literal`,value:`"you"`},{name:`literal`,value:`"claude"`}]}],raw:`Author[]`},description:"Who wrote each line of `text`."},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:`The doc's threads.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:"What sends them: the step's decision button (`Threads`)."},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc can't be changed any more (a step you've passed): no editing or new comments.`}}}})))()}function sn(e){let[t,n]=(0,ln.useState)(!1),[r,i]=(0,ln.useState)(!1),[a,o]=(0,ln.useState)(null),s=async t=>{i(!0),o(null);try{await t.run(),n(!1),e.onDone()}catch(e){o(String(e))}finally{i(!1)}},[c]=e.choices,{keep:l}=e;return(0,z.jsxs)(`div`,{className:`split-button`,children:[a&&(0,z.jsx)(`span`,{className:`error`,children:a}),(0,z.jsx)(`button`,{className:`primary split-main`,onClick:()=>s(c),disabled:r,title:c.detail,children:r?`Sending…`:c.label}),(0,z.jsx)(`button`,{className:`primary split-arrow`,onClick:()=>n(e=>!e),disabled:r,"aria-label":e.more,"aria-expanded":t,children:`▾`}),t&&(0,z.jsxs)(`div`,{className:`split-menu`,role:`menu`,children:[e.choices.map(e=>(0,z.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(e),disabled:r,children:[(0,z.jsx)(`span`,{className:`split-label`,children:e.label}),(0,z.jsx)(`span`,{className:`split-detail muted`,children:e.detail})]},e.label)),(0,z.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(l),disabled:r||!l.enabled,children:[(0,z.jsx)(`span`,{className:`split-label`,children:l.label}),(0,z.jsx)(`span`,{className:`split-detail muted`,children:l.enabled?l.detail:l.why})]})]})]})}function cn(e){return e===1?`your comment`:`your ${e} comments`}var ln,z;function un(){return(un=e((()=>{ln=d(),z=M(),sn.__docgenInfo={description:``,methods:[],displayName:`DecisionButton`,props:{choices:{required:!0,tsType:{name:`Array`,elements:[{name:`Choice`}],raw:`Choice[]`},description:`The choices, the default first.`},keep:{required:!0,tsType:{name:`intersection`,raw:`Choice & { enabled: boolean; why: string }`,elements:[{name:`Choice`},{name:`signature`,type:`object`,raw:`{ enabled: boolean; why: string }`,signature:{properties:[{key:`enabled`,value:{name:`boolean`,required:!0}},{key:`why`,value:{name:`string`,required:!0}}]}}]},description:`"No, keep …": what to change goes with it. Off until there's something to send.`},more:{required:!0,tsType:{name:`string`},description:`The arrow's label, e.g. "Other ways to approve the plan".`},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`After any choice went through.`}}}})))()}function dn(e){let{slug:t,flow:n}=e,r=ue(n,`plan`),i=!r&&j(n)&&e.status===`working`,o=oe(n)&&!i,s=a(n),c=n.mode===null?i?`Claude is planning, in plan mode.`:o?`Claude's plan is waiting for you. Comment on it to refine it, or approve it.`:j(n)?`Claude is planning, in plan mode.`:`No plan yet: submit the brief first.`:mn[n.mode]??`You approved the plan (${n.mode}).`;return(0,pn.jsxs)(`div`,{className:`plan-pane`,children:[(0,pn.jsxs)(`div`,{className:`plan-bar`,children:[(0,pn.jsxs)(`span`,{className:`muted`,children:[i&&(0,pn.jsx)(`span`,{className:`dot busy pulse`}),` `,c]}),o&&(0,pn.jsx)(fn,{slug:t,queued:s,onChanged:e.onChanged,onRestarted:e.onRestarted,onApproved:e.onApproved})]}),(0,pn.jsx)(rn,{slug:t,doc:ne,text:n.plan,readOnly:r?`Read-only: you approved it. Start over to plan again.`:void 0,empty:j(n)?`Claude presents the plan here once it has looked into the brief: the approach, the criteria and the decisions behind them. Select text to comment on it; Claude refines the plan with you.`:`The plan shows here once you submit the brief: Claude researches it in plan mode and presents how the work will be done, for you to refine and approve.`,seen:n.planSeen,authors:n.planAuthors,threads:be(n,ne),queued:s,sentBy:o?`No, keep planning sends them`:`No, keep planning sends them once Claude stops`},t)]})}function fn(e){let t=t=>async()=>{await h.submitPlan(e.slug,t)&&e.onRestarted?.(),e.onApproved?.()};return(0,pn.jsx)(sn,{choices:c.map(e=>({label:e.label,detail:e.detail,run:t(e.approval)})),keep:{label:`No, keep planning`,detail:`Sends ${cn(e.queued)}; Claude revises the plan.`,why:`Comment on the plan first, to say what to change.`,enabled:e.queued>0,run:()=>h.keepPlanning(e.slug)},more:`Other ways to approve the plan`,onDone:e.onChanged})}var pn,mn;function hn(){return(hn=e((()=>{w(),on(),un(),g(),pn=M(),mn={acceptEdits:`You approved the plan: Claude builds it and auto-accepts edits.`,default:`You approved the plan: Claude builds it and asks before each edit.`},dn.__docgenInfo={description:``,methods:[],displayName:`PlanPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!1,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:`The item's session's status: while Claude works, it's revising the plan.`},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}},fn.__docgenInfo={description:`Approve: the main button is Claude's first choice, named; the arrow shows the others.`,methods:[],displayName:`ApproveButton`,props:{slug:{required:!0,tsType:{name:`string`},description:``},queued:{required:!0,tsType:{name:`number`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function gn(e){let{slug:t,flow:n,status:r}=e,i=n.mode!==null&&r===`working`,o=n.mode!==null&&r===`blocked`,s=i&&!n.accepted,c=re(n,r),l=c||n.accepted&&n.mode!==null&&n.doc!==null&&!se(r),u=a(n),d=[u>0&&cn(u),n.docEdited&&`your edits to the doc`].filter(Boolean).join(` and `),f=o?n.accepted?`Claude is publishing the work, and waits on a dialog in its session: answer it in the Claude panel.`:`Claude is building the plan, and waits on a dialog in its session: answer it in the Claude panel. Review what it built once it stops.`:s?`Claude is building the plan. This doc says what it built, and why, as it goes.`:n.accepted?i?`You accepted the work. Claude is publishing it: by default, opening or updating its pull request.`:`You accepted the work as this doc says it is. Docket can't tell whether Claude published it: check the chat, and press Publish to have Claude try.`:c?`Claude has stopped: review what it built. Comment on the doc or edit it to say how the work should be, or accept it.`:n.mode===null?null:`Claude builds the plan here once it starts.`;return(0,_n.jsxs)(`div`,{className:`plan-pane`,children:[f&&(0,_n.jsxs)(`div`,{className:`plan-bar`,children:[(0,_n.jsxs)(`span`,{className:`muted`,children:[i&&(0,_n.jsx)(`span`,{className:`dot busy pulse`}),` `,f]}),l&&(0,_n.jsx)(sn,{choices:[{label:n.accepted?`Publish`:`Accept`,detail:n.accepted?`Have Claude publish the work: push it, and open its pull request or update the one already open.`:`Accept the work as this doc says it is, and have Claude publish it: push it, and open or update its pull request.`,run:()=>h.acceptWork(t)}],keep:{label:`No, keep building`,detail:`Sends ${d}; Claude changes the code to match the doc.`,why:`Comment on the doc or edit it first, to say what to change.`,enabled:u>0||n.docEdited,run:()=>h.keepBuilding(t)},more:`Other ways to finish the review`,onDone:e.onChanged})]}),(0,_n.jsx)(rn,{slug:t,text:n.doc,empty:j(n)?`Review: what Claude built, the decisions behind it and the evidence for each criterion, as it works.`:`Review: what Claude built and why, shared by you and Claude. Submit the brief to start, or write it yourself.`,seen:n.seen,authors:n.authors,threads:be(n,ge),queued:u,sentBy:l?`No, keep building sends them`:`No, keep building sends them once Claude stops`},t)]})}var _n;function vn(){return(vn=e((()=>{w(),on(),un(),g(),_n=M(),gn.__docgenInfo={description:``,methods:[],displayName:`ReviewPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!0,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function yn(e,t=Date.now()/1e3){let n=Math.max(0,t-e);return n<60?`just now`:n<3600?`${Math.floor(n/60)}m ago`:n<86400?`${Math.floor(n/3600)}h ago`:new Date(e*1e3).toLocaleDateString()}function bn(e){let{slug:t}=e,n=e.doc??`doc.md`,[r,i]=(0,xn.useState)(null),[a,o]=(0,xn.useState)(null),[s,c]=(0,xn.useState)(null),[l,u]=(0,xn.useState)(null);(0,xn.useEffect)(()=>{let e=!0;return h.docHistory(t,n).then(t=>e&&i(t)).catch(t=>e&&u(String(t))),()=>{e=!1}},[t,n,e.current]),(0,xn.useEffect)(()=>{if(!a)return c(null);let e=!0;return h.docVersion(t,a,n).then(t=>e&&c(t)).catch(t=>e&&u(String(t))),()=>{e=!1}},[t,n,a]);let d=ke(u),f=(0,xn.useMemo)(()=>De(s??``),[s]),p=(0,xn.useMemo)(()=>s===null||e.current===null?new Set:Vt(e.current,s),[s,e.current]),m=r?.[0]?.id,ee=async r=>{if(await ht(`Restore the version from ${yn(r.at)} ("${r.summary}")? It becomes the doc's newest version; nothing is lost.`,`Restore`))try{await h.restoreDoc(t,r.id,n),e.onRestored()}catch(e){u(String(e))}},g=r?.find(e=>e.id===a);return(0,B.jsxs)(`div`,{className:`doc-pane history`,children:[(0,B.jsxs)(`aside`,{className:`versions`,"aria-label":`Versions`,children:[l&&(0,B.jsx)(`div`,{className:`error`,children:l}),r===null?(0,B.jsx)(`p`,{className:`muted`,children:`Loading…`}):r.length===0?(0,B.jsx)(`p`,{className:`muted`,children:`No versions yet. Every change, by you or Claude, becomes one.`}):(0,B.jsx)(`ol`,{children:r.map(e=>(0,B.jsx)(`li`,{children:(0,B.jsxs)(`button`,{className:`version ${a===e.id?`on`:``}`,"aria-current":a===e.id?`true`:void 0,onClick:()=>o(e.id),children:[(0,B.jsx)(`span`,{className:`who ${e.author}`,children:e.author===`you`?`You`:`Claude`}),(0,B.jsx)(`span`,{className:`summary`,children:e.summary}),(0,B.jsxs)(`span`,{className:`muted small`,children:[yn(e.at),e.id===m&&` · current`]})]})},e.id))})]}),(0,B.jsxs)(`div`,{className:`doc-main`,children:[g&&(0,B.jsxs)(`div`,{className:`doc-tools`,children:[(0,B.jsx)(`span`,{className:`muted`,children:g.id===m?`The current version.`:`Highlighted: what differs from the current doc.`}),g.id!==m&&(0,B.jsx)(`button`,{className:`primary`,onClick:()=>ee(g),children:`Restore this version`})]}),s===null?(0,B.jsx)(`div`,{className:`doc-empty muted`,children:`Pick a version to see it.`}):(0,B.jsx)(`div`,{className:`doc`,ref:e=>{if(e)for(let t of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(t.dataset.line),n=Number(t.dataset.lineEnd),r=!1;for(let t=e;t<n;t++)p.has(t)&&(r=!0);t.classList.toggle(`changed`,r)}},dangerouslySetInnerHTML:{__html:f},onClick:d})]})]})}var xn,B;function Sn(){return(Sn=e((()=>{xn=d(),w(),Ae(),xe(),Ut(),gt(),B=M(),bn.__docgenInfo={description:`One doc's history: every version of the item doc, the plan or the brief, newest first, with who
made it. Picking one shows it, with what differs from the current text highlighted. Restoring it
adds it as a new version; nothing in the history is ever lost.`,methods:[],displayName:`History`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof BRIEF_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`BRIEF_DOC`},{name:`PLAN_DOC`}]},description:`Which doc (default the item doc).`},current:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`Its current text, to compare with (and to reload the list when it changes).`},onRestored:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function Cn(e){let{item:n,flow:a}=e,[o,s]=(0,Dn.useState)(!1),[c,l]=(0,Dn.useState)(null),[u,d]=(0,Dn.useState)(!1),p=i(a,e.view),ee=ie(a),g=de(e.states,n),v=En(a?a.doc:void 0)&&g===`working`,te=En(a?a.plan:void 0)&&g===`working`,y=async()=>{if(a?.brief){s(!0),l(null);try{await h.submitBrief(n.slug,a.brief),e.onChanged(),re(`plan`)}catch(e){l(String(e))}finally{s(!1)}}},re=t=>{d(!1),e.onView(t)},b=Le(e.states,n)[0],x=He(e.states,n),S=a&&_(a),C=ct(n,S,e.states,e.code),w=C===`needs_you`&&!b?mt(e.code,!!S?.accepted,!1):[];return(0,V.jsxs)(`div`,{className:`item-tab`,children:[(0,V.jsxs)(`header`,{className:`item-head`,children:[(0,V.jsx)(`span`,{className:`item-title`,title:n.title,children:n.title}),a&&(0,V.jsxs)(`span`,{className:`item-status ${C??`none`}`,title:`What the item needs from you, from its docs and its sessions`,children:[C&&(0,V.jsx)(`span`,{className:`dot ${qe(C)}`}),C?et[C]:`Not started`]}),b&&(b.task||b.msg||b.kind)&&(0,V.jsxs)(`span`,{className:`item-reason`,title:`${Qe(b)}: ${$e(b)}`,children:[b.task&&(0,V.jsxs)(`b`,{children:[b.task,`: `]}),$e(b)]}),w.length>0&&(0,V.jsx)(`span`,{className:`item-reason`,title:w.map(e=>e.text).join(`
`),children:w.map(e=>e.text).join(`; `)}),x&&!Pe(e.shown,x)&&(0,V.jsx)(`button`,{className:`item-chat primary`,onClick:()=>e.onShow(x,{answer:!0}),title:x.kind===`task`?`The ${x.task} session is waiting on a dialog: show it in the Claude panel, to type into`:`The item's session is waiting on a dialog: show it in the Claude panel`,children:`Answer`})]}),(0,V.jsxs)(`nav`,{className:`tracker`,"aria-label":`Item progress`,children:[n.tags.url?(0,V.jsx)(`button`,{className:`link item-source`,onClick:()=>N(n.tags.url),title:`Open ${n.id} where it came from: ${n.tags.url}`,children:Ge(n)}):(0,V.jsx)(`span`,{className:`item-source muted`,title:n.id,children:Ge(n)}),(0,V.jsx)(`ol`,{children:fe.map((e,n)=>{let i=a?f(a,e,g):{text:``,done:!1,busy:!1},o=t(a,e),s=e===`plan`?ne:ge,c=a&&!o&&e!==`brief`;return(0,V.jsxs)(`li`,{className:`track-step ${i.done?`done`:``} ${ee===e?`current`:``} ${o?`locked`:``}`,children:[n>0&&(0,V.jsx)(`span`,{className:`track-line`,"aria-hidden":!0}),(0,V.jsxs)(`button`,{"aria-current":p===e?`page`:void 0,className:p===e?`on`:``,onClick:()=>re(e),disabled:o,title:o?`Review opens once you approve the plan, and Claude builds it`:void 0,children:[(0,V.jsx)(`span`,{className:`track-dot`,"aria-hidden":!0,children:i.done?`✓`:n+1}),(0,V.jsxs)(`span`,{className:`track-text`,children:[(0,V.jsxs)(`span`,{className:`track-label`,children:[he[e],(i.busy||c&&(e===`plan`?te:v))&&(0,V.jsx)(`span`,{className:`dot busy pulse`,"aria-label":`Claude is at work`}),c&&!!ye(a,s)&&(0,V.jsxs)(`span`,{className:`count`,title:`Open threads`,children:[`💬`,ye(a,s)]}),c&&!!r(a,s)&&(0,V.jsxs)(`span`,{className:`count question`,title:`Questions from Claude`,children:[`?`,r(a,s)]})]}),(0,V.jsx)(`span`,{className:`track-state`,children:i.text})]})]})]},e)})}),(0,V.jsxs)(`span`,{className:`step-action`,children:[a&&m(a)===`brief`&&a.briefSubmitted===null&&p!==`brief`&&(0,V.jsx)(`button`,{className:`primary`,onClick:y,disabled:o||!a.brief?.trim(),title:`Start the item's Claude session with the brief: it plans the work in plan mode for you to approve.`,children:o?`Submitting…`:`Submit brief`}),(0,V.jsx)(`button`,{"aria-pressed":u,className:u?`on`:``,onClick:()=>d(e=>!e),title:`Every version of the ${he[p].toLowerCase()}, by you or Claude`,children:`History`})]})]}),(0,V.jsx)(bt,{slug:n.slug,code:e.code,problem:e.codeProblem,repo:n.tags.repo}),c&&(0,V.jsx)(`div`,{className:`error item-error`,children:c}),(0,V.jsx)(`div`,{className:`step-body`,children:a&&(u?(0,V.jsx)(Tn,{step:p,slug:n.slug,flow:a,onChanged:e.onChanged,onDone:()=>d(!1)}):(0,V.jsx)(wn,{step:p,item:n,flow:a,status:g,onChanged:e.onChanged,onRestarted:e.onRestarted,onAdvance:re}))})]})}function wn(e){let{step:t,item:n,flow:r,status:i,onChanged:a}=e;return t===`brief`?(0,V.jsx)(Wt,{slug:n.slug,flow:r,onChanged:a,onSubmitted:()=>e.onAdvance(`plan`)},n.slug):t===`plan`?(0,V.jsx)(dn,{slug:n.slug,flow:r,status:i,onChanged:a,onRestarted:e.onRestarted,onApproved:()=>e.onAdvance(`review`)},n.slug):(0,V.jsx)(gn,{slug:n.slug,flow:r,status:i,onChanged:a},n.slug)}function Tn({step:e,slug:t,flow:n,onChanged:r,onDone:i}){let a=()=>{r(),i()};return e===`brief`?(0,V.jsx)(bn,{slug:t,doc:l,current:n.brief,onRestored:a},`${t}-brief`):e===`plan`?(0,V.jsx)(bn,{slug:t,doc:ne,current:n.plan,onRestored:a},`${t}-plan`):(0,V.jsx)(bn,{slug:t,doc:ge,current:n.doc,onRestored:a},`${t}-doc`)}function En(e){let t=(0,Dn.useRef)(null),[,n]=(0,Dn.useState)(0),r=Date.now();!t.current||t.current.text===void 0?t.current={text:e,at:0}:t.current.text!==e&&(t.current={text:e,at:r});let i=r-t.current.at<On;return(0,Dn.useEffect)(()=>{if(!i)return;let e=window.setTimeout(()=>n(e=>e+1),On);return()=>clearTimeout(e)}),i}var Dn,V,On;function kn(){return(kn=e((()=>{Dn=d(),vt(),Ye(),w(),yt(),pt(),Kt(),hn(),vn(),Sn(),g(),Je(),Be(),V=M(),On=2e4,Cn.__docgenInfo={description:`The item's pinned tab. Submitting the brief opens the item's session and starts its work the first
time. Only you switch the step.`,methods:[],displayName:`ItemTab`,props:{item:{required:!0,tsType:{name:`Item`},description:``},flow:{required:!0,tsType:{name:`union`,raw:`Flow | null`,elements:[{name:`Flow`},{name:`null`}]},description:``},view:{required:!0,tsType:{name:`union`,raw:`View | undefined`,elements:[{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},{name:`undefined`}]},description:``},onView:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(v: View) => void`,signature:{arguments:[{type:{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},name:`v`}],return:{name:`void`}}},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows (App owns it), and how to show another session there.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget, opts?: { answer?: boolean }) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`},{type:{name:`signature`,type:`object`,raw:`{ answer?: boolean }`,signature:{properties:[{key:`answer`,value:{name:`boolean`,required:!1}}]}},name:`opts`}],return:{name:`void`}}},description:"`answer`: opened by Answer, to type into its dialog."},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`A doc changed here (a save, submit or restore): read it again.`},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`Approving the plan with clear context started a new session: attach the Claude panel to it.`},code:{required:!1,tsType:{name:`union`,raw:`CodeState | null`,elements:[{name:`CodeState`},{name:`null`}]},description:"Where the item's code stands (`lib/code.ts`), and the app-wide problem reading GitHub."},codeProblem:{required:!1,tsType:{name:`string`},description:``}}}})))()}function An({item:e,states:t,shown:n,onShow:r}){let i=Re(t,e);if(!i)return(0,H.jsxs)(`div`,{className:`session-tree empty`,children:[(0,H.jsx)(`p`,{className:`muted`,children:`No Claude session is running for this item.`}),(0,H.jsx)(`button`,{onClick:()=>r({kind:`worker`,slug:e.slug}),children:`Open the session in the Claude panel`})]});let a=e=>{let t=Pe(e.target,n);return(0,H.jsxs)(`li`,{children:[(0,H.jsxs)(`button`,{className:`session-node ${t?`on`:``}`,"aria-current":t?`true`:void 0,onClick:()=>r(e.target),title:t?`Shown in the Claude panel`:`Show in the Claude panel`,children:[(0,H.jsx)(`span`,{className:`dot ${e.status===`working`?`busy pulse`:e.status===`blocked`?`err`:e.status===`unknown`?``:`ok`}`}),(0,H.jsx)(`span`,{className:`session-label`,children:e.label}),e.reason&&(0,H.jsx)(`span`,{className:`session-reason`,title:e.reason,children:e.reason}),(0,H.jsx)(`span`,{className:`session-status muted`,children:Pn[e.status]})]}),e.children.length>0&&(0,H.jsx)(`ul`,{children:e.children.map(a)})]},e.agent||e.label)};return(0,H.jsx)(`nav`,{className:`session-tree`,"aria-label":`The item's sessions`,children:(0,H.jsx)(`ul`,{children:a(i)})})}function jn(e){return(e.status===`unknown`?0:1)+e.children.reduce((e,t)=>e+jn(t),0)}function Mn(e){let[t,n]=(0,Nn.useState)(!1),r=(0,Nn.useRef)(null),i=Re(e.states,e.item),a=i?jn(i):0,o=i?[i,...i.children].some(e=>e.status===`blocked`):!1;return(0,Nn.useEffect)(()=>{if(!t)return;let e=e=>{r.current&&!r.current.contains(e.target)&&n(!1)};return document.addEventListener(`mousedown`,e),()=>document.removeEventListener(`mousedown`,e)},[t]),(0,H.jsxs)(`div`,{className:`sessions-menu`,ref:r,children:[(0,H.jsxs)(`button`,{className:`link ${t?`on`:``}`,"aria-expanded":t,"aria-haspopup":`true`,onClick:()=>n(e=>!e),title:`The item's Claude sessions`,children:[o&&(0,H.jsx)(`span`,{className:`dot err`,"aria-label":`A session is waiting on you`}),`Sessions`,a?` (${a})`:``]}),t&&(0,H.jsx)(`div`,{className:`sessions-pop`,children:(0,H.jsx)(An,{item:e.item,states:e.states,shown:e.shown,onShow:t=>{e.onShow(t),n(!1)}})})]})}var Nn,H,Pn;function Fn(){return(Fn=e((()=>{Nn=d(),Be(),H=M(),Pn={working:`working`,blocked:`waiting on you`,idle:`idle`,done:`idle`,unknown:`not running`},An.__docgenInfo={description:``,methods:[],displayName:`SessionTree`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows now.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}},Mn.__docgenInfo={description:`The Claude panel's Sessions switcher: how many of the item's sessions run, and the tree of them to
pick from. Picking one shows it in the panel and closes the list.`,methods:[],displayName:`SessionsMenu`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:``},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}}})))()}function In(){let[e,t]=(0,zn.useState)(null),[n,r]=(0,zn.useState)(()=>localStorage.getItem(Bn));(0,zn.useEffect)(()=>{let e=!1,n=x(`update-status`,n=>{e=!0,t(n.payload)});return h.updateStatus().then(n=>e||t(n)),()=>void n.then(e=>e())},[]);let i=e&&e.state!==`off`&&e.state!==`current`?e:null;return{status:i,folded:!!i&&n===Vn(i),setFolded:e=>{let t=e&&i?Vn(i):``;localStorage.setItem(Bn,t),r(t)}}}function Ln({update:{status:e,folded:t,setFolded:n}}){if(!e||t)return null;let r=e.state===`available`?e.count-e.titles.length:0;return(0,U.jsxs)(`section`,{className:`update-popup`,role:`status`,"aria-label":Hn[e.state],children:[(0,U.jsxs)(`strong`,{children:[Hn[e.state],e.state===`available`&&e.count>0&&(0,U.jsxs)(`span`,{className:`muted`,children:[` · `,e.count===1?`1 change`:`${e.count} changes`]})]}),e.state===`available`&&(0,U.jsxs)(U.Fragment,{children:[e.titles.length>0&&(0,U.jsxs)(`ul`,{children:[e.titles.map((e,t)=>(0,U.jsx)(`li`,{title:e,children:e},t)),r>0&&(0,U.jsxs)(`li`,{className:`muted`,children:[`and `,r,` more`]})]}),(0,U.jsx)(`p`,{className:`muted`,children:`Docket builds the update, then restarts. Claude sessions keep running; terminals close.`})]}),e.state===`updating`&&(0,U.jsxs)(U.Fragment,{children:[(0,U.jsxs)(`p`,{children:[e.step,`…`]}),(0,U.jsx)(`p`,{className:`muted`,children:`You can keep working. Docket restarts when it's ready. Claude sessions keep running; terminals close.`})]}),e.state===`failed`&&(0,U.jsxs)(U.Fragment,{children:[(0,U.jsx)(`p`,{children:`You're still on the version you had.`}),(0,U.jsx)(`pre`,{children:e.message})]}),(0,U.jsxs)(`div`,{className:`update-actions`,children:[e.state===`failed`&&(0,U.jsx)(`button`,{onClick:()=>_t(e.log),children:`Show log`}),(0,U.jsx)(`button`,{onClick:()=>n(!0),children:e.state===`updating`?`Hide`:`Later`}),e.state!==`updating`&&(0,U.jsx)(`button`,{className:`primary`,onClick:()=>h.installUpdate(),children:e.state===`failed`?`Retry`:`Update`})]})]})}function Rn({update:{status:e,folded:t,setFolded:n}}){return!e||!t?null:(0,U.jsx)(`button`,{className:`update-button`,onClick:()=>n(!1),children:e.state===`available`?`Update`:e.state===`updating`?`Updating…`:`Update failed`})}var zn,U,Bn,Vn,Hn;function Un(){return(Un=e((()=>{zn=d(),le(),vt(),w(),U=M(),Bn=`docket.updateFolded`,Vn=e=>e.state===`failed`?`failed:${e.commit}`:e.commit,Hn={available:`Update available`,updating:`Updating Docket`,failed:`Update failed`},Ln.__docgenInfo={description:``,methods:[],displayName:`UpdatePopup`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}},Rn.__docgenInfo={description:`Stands in for the folded popup, in the bottom bar.`,methods:[],displayName:`UpdateButton`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}}})))()}function Wn({area:e,edge:t,size:n,min:r,max:i,onResize:a,onDone:o,label:s}){let c=(0,Gn.useRef)(null),l=t===`top`,u=t===`right`?1:-1,d=e=>l?e.clientY:e.clientX;return(0,Kn.jsx)(`div`,{className:`splitter ${t}`,style:{gridArea:e},role:`separator`,"aria-orientation":l?`horizontal`:`vertical`,"aria-label":s,onPointerDown:e=>{e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),c.current={start:d(e),size:n},document.body.classList.add(l?`resizing-v`:`resizing-h`)},onPointerMove:e=>{let t=c.current;t&&a(Math.round(Math.min(i,Math.max(r,t.size+u*(d(e)-t.start)))))},onPointerUp:e=>{c.current&&(c.current=null,e.currentTarget.releasePointerCapture(e.pointerId),document.body.classList.remove(`resizing-v`,`resizing-h`),o())}})}var Gn,Kn;function qn(){return(qn=e((()=>{Gn=d(),Kn=M(),Wn.__docgenInfo={description:"A drag handle on one edge of a grid area. Dragging changes that panel's size in px.\n`edge` is the side of the area the handle sits on; dragging away from the panel grows it.",methods:[],displayName:`Splitter`,props:{area:{required:!0,tsType:{name:`string`},description:``},edge:{required:!0,tsType:{name:`union`,raw:`"left" | "right" | "top"`,elements:[{name:`literal`,value:`"left"`},{name:`literal`,value:`"right"`},{name:`literal`,value:`"top"`}]},description:``},size:{required:!0,tsType:{name:`number`},description:``},min:{required:!0,tsType:{name:`number`},description:``},max:{required:!0,tsType:{name:`number`},description:``},onResize:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(px: number) => void`,signature:{arguments:[{type:{name:`number`},name:`px`}],return:{name:`void`}}},description:``},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},label:{required:!0,tsType:{name:`string`},description:``}}}})))()}function Jn(e,t,n=null){if(e.kind===`settings`||e.kind===`workspace`)return{key:`settings`,spec:{kind:`settings-shell`}};if(e.kind===`home`&&n)return{key:`docket:${n}`,spec:{kind:`docket-shell`,name:n}};if(e.kind===`item`&&t){let e=t.docket?.dirs[0]??t.docket?.cwd??``;return{key:`item:${t.slug}:${e}`,spec:{kind:`shell`,slug:t.slug}}}return{key:`home`,spec:{kind:`home`}}}function Yn(e,t,n=8){let r=t.key.startsWith(`item:`)?t.key.split(`:`).slice(0,2).join(`:`)+`:`:null;return[t,...e.filter(e=>e.key!==t.key&&!(r&&e.key.startsWith(r)))].slice(0,n)}function Xn(){return(Xn=e((()=>{})))()}function Zn(e,t,n=100){if($n(tr(e),t))return e;let r=[...e.list.slice(0,e.at+1),t].slice(-n);return{list:r,at:r.length-1}}function Qn(e,t){if($n(tr(e),t))return e;let n=[...e.list];return n[e.at]=t,{list:n,at:e.at}}var $n,er,tr,nr,rr,ir,ar;function or(){return(or=e((()=>{$n=(e,t)=>!!e&&e.ctx===t.ctx&&e.tab===t.tab,er=e=>({list:[e],at:0}),tr=e=>e.list[e.at],nr=e=>e.at>0,rr=e=>e.at<e.list.length-1,ir=e=>nr(e)?{...e,at:e.at-1}:e,ar=e=>rr(e)?{...e,at:e.at+1}:e})))()}function sr(){let e=It(!0,h.openOrchestrator);return(0,G.jsx)(Ft,{session:e.session,onRetry:e.open,onExit:e.ended})}function cr(e,t){(0,W.useEffect)(()=>{let n,r=x(e,()=>{clearTimeout(n),n=window.setTimeout(t,150)});return()=>{clearTimeout(n),r.then(e=>e())}},[e,t])}function lr({name:e,on:t,onClick:n,icon:r,disabled:i}){return(0,G.jsx)(`button`,{className:`icon-toggle ${t?`on`:``}`,onClick:n,disabled:i,title:e,"aria-label":e,"aria-pressed":t,children:r})}function ur(e,t){let[n,r]=(0,W.useState)(()=>{let n=localStorage.getItem(e);return n===null?t:n===`1`});return[n,()=>r(t=>(localStorage.setItem(e,t?`0`:`1`),!t))]}function dr(e,t){try{return JSON.parse(localStorage.getItem(e)??`null`)??t}catch{return t}}function fr(){try{return{...mr,...JSON.parse(localStorage.getItem(`docket.layout`)??`{}`)}}catch{return mr}}function pr(){let[e,t]=(0,W.useState)([]),[n,r]=(0,W.useState)(null),[i,a]=(0,W.useState)(null),[s,c]=(0,W.useState)([]),[l,u]=(0,W.useState)({}),[d,f]=(0,W.useState)({items:{}}),[m,ee]=(0,W.useState)(()=>dr(`docket.views`,{})),[g,_]=(0,W.useState)({state:`none`}),[v,te]=(0,W.useState)(null),y=async(e,t)=>{te(e);try{await t()}catch(e){_({state:`error`,msg:String(e)})}finally{te(t=>t===e?null:t)}},[ne,re]=(0,W.useState)(ut),[b,ie]=(0,W.useState)(!0),[S,C]=(0,W.useState)(null),[w,ae]=(0,W.useState)([]),oe=S??[],se={dockets:oe,workspaces:w},[ce,le]=(0,W.useState)(()=>localStorage.getItem(`docket.docket`)??``),ue=e=>{localStorage.setItem(`docket.docket`,e),le(e)},de=e.some(e=>!e.docket),T=[...oe].sort((e,t)=>o(e).localeCompare(o(t)))[0]?.name??``,fe=ce===`\0none`&&de?st:S?oe.length?oe.some(e=>e.name===ce)?ce:T:``:ce===`\0none`?``:ce,[pe]=(0,W.useState)(()=>{let e=dr(`docket.openTabs`,[]).filter(Ue),t=localStorage.getItem(`docket.activeTab`);return{open:e,ctx:t!==null&&e.includes(t)?t:e[0]??``}}),me=(0,W.useRef)(!1),[E,he]=(0,W.useState)(pe.open),[ge,_e]=(0,W.useState)(()=>er({ctx:pe.ctx,tab:pe.ctx})),D=tr(ge);(0,W.useEffect)(()=>localStorage.setItem(`docket.openTabs`,JSON.stringify(E)),[E]),(0,W.useEffect)(()=>localStorage.setItem(`docket.activeTab`,D.ctx),[D.ctx]),(0,W.useEffect)(()=>localStorage.setItem(`docket.views`,JSON.stringify(m)),[m]);let O=Ve(D.ctx),k=D.ctx?O.slug:null,A=k!==null,ye=D.ctx?O.page:{kind:`home`},be=O.docket===`\0none`?null:O.docket,j=D.ctx===it,xe=In(),[Se,Ce]=ur(`docket.queue`,!0),[we,De]=ur(`docket.chat`,!0),[ke,Ae]=ur(`docket.shell`,!0),[je,Me]=(0,W.useState)([]),[Ne,M]=(0,W.useState)(fr),Pe=e=>t=>M(n=>({...n,[e]:t})),Le=()=>M(e=>(localStorage.setItem(`docket.layout`,JSON.stringify(e)),e)),[Re,Be]=(0,W.useState)(null),He=e=>{Be(null),e.ctx&&(he(t=>Fe(t,e.ctx)),e.ctx.startsWith(`docket:`)&&ue(e.ctx.slice(7)))},Ge=(e,t=!1)=>{He(e),_e(n=>t?Qn(n,e):Zn(n,e))},Ke=(e,t=!1)=>Ge({ctx:e,tab:e},t),qe=e=>{let t=e(ge);t!==ge&&(He(tr(t)),_e(t))},Je=()=>qe(ir),Ye=()=>qe(ar),Qe=e=>Ke(lt(e)),$e=e=>Ke(Xe(e)),et=e=>{e.kind!==`item`&&Ke(ft(e,fe))},at=(e,t=null)=>{Ge({ctx:D.ctx,tab:e}),t&&Be({path:e,line:t})},ct=e=>{let{open:t,next:n}=tt(E,e);he(t),D.ctx===e&&Ge({ctx:n,tab:n})},pt=e=>{let t=E.includes(e)?e:E[0]??``;Ge({ctx:t,tab:t},!0)},mt={goBack:Je,goForward:Ye},gt=(0,W.useRef)(mt);gt.current=mt,(0,W.useEffect)(()=>{let e=e=>{if(!(!(e.metaKey||e.ctrlKey)||e.altKey||e.shiftKey)){if(e.key===`[`)gt.current.goBack();else if(e.key===`]`)gt.current.goForward();else return;e.preventDefault()}};return window.addEventListener(`keydown`,e),()=>window.removeEventListener(`keydown`,e)},[]);let N=e.find(e=>e.slug===k)??null,[_t,vt]=ur(`docket.files`,!1),yt=(0,W.useRef)(null),bt=(0,W.useCallback)(()=>{h.listItems().then(t),h.itemProgress().then(u),h.itemCode().then(e=>f(e??{items:{}}))},[]),St=(0,W.useCallback)(()=>{k&&(h.readSelection(k).then(r),h.readFlow(k).then(a))},[k]);(0,W.useEffect)(bt,[bt]),(0,W.useEffect)(()=>{a(null)},[k]),(0,W.useEffect)(()=>{h.agentStatuses().then(e=>c(e??[]));let e=x(`agent-status`,e=>c(e.payload));return()=>void e.then(e=>e())},[]),(0,W.useEffect)(St,[St]),cr(`items-changed`,bt),cr(`items-changed`,St);let Ct=(0,W.useCallback)(()=>{h.listDockets().then(C),h.listWorkspaces().then(ae)},[]);(0,W.useEffect)(()=>{if(!S)return;let e=new Set(S.map(e=>e.name)),t=t=>{let n=Ve(t).docket;return!n||n===`\0none`||e.has(n)},n=Xe(fe),r=!me.current;me.current=!0;let i=D.ctx&&!t(D.ctx)||r&&!D.ctx;he(e=>{let a=e.filter(t);return i||r&&!a.length?Fe(a,n):a.length===e.length?e:a}),_e(e=>{let i=tr(e);return i.ctx&&!t(i.ctx)||r&&!i.ctx?Qn(e,{ctx:n,tab:n}):e})},[S]),(0,W.useEffect)(Ct,[Ct]),cr(`dockets-changed`,Ct);let[Tt,Ot]=(0,W.useState)(null),At=j?`settings`:A?`item`:be?`docket`:`all`,Mt=A?N?.docket?.name??null:j?null:be,Ft=A?k:null,It=j?Tt:null;(0,W.useEffect)(()=>{h.setFocus({view:At,docket:Mt,item:Ft,section:It}).catch(()=>{})},[At,Mt,Ft,It]);let zt=A?`item:${k}`:``;(0,W.useEffect)(()=>{re(A&&k?{kind:`worker`,slug:k}:ut),ie(!0)},[zt]),(0,W.useEffect)(()=>{if(_({state:`none`}),!k)return;let e=!0;return h.sessionAlive(k).then(t=>e&&t&&_({state:`live`,n:Date.now()})),()=>{e=!1}},[k]),(0,W.useEffect)(()=>{k&&g.state===`none`&&s.some(e=>e.slug===k&&!e.task&&e.status!==`unknown`)&&_({state:`live`,n:Date.now()})},[k,s,g]);let Vt=()=>{k&&(_({state:`opening`}),h.openItem(k).then(()=>_({state:`live`,n:Date.now()})).catch(e=>_({state:`error`,msg:String(e)})))},Ht=async()=>{if(!N)return;let e=N.docket,t=`End this item's Claude session?

`+(e?.dirs.length?`This deletes the item's working folders:\n${e.dirs.join(`
`)}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`:``)+(e?`The item stays in docket ${p(oe,e.name)} with its notes, brief, plan and review. Opening a session again prepares its folders fresh.`:`Its notes, brief, plan and review are kept.`);if(!await ht(t,e?.dirs.length?`End and delete`:`End session`))return;let n=N.slug;await y(n,async()=>{let t=await h.closeItem(n);if(t.length&&e){if(await ht(`Claude has stopped, but the item's working folders couldn't be deleted:\n\n${t.join(`
`)}\n\nYou can fix this (e.g. enable the plugin in Settings) and End session again.

Or end anyway and leave the folders on disk?`,`End anyway`)){let t=await h.closeItem(n,!0);_(t.length?{state:`error`,msg:`Ended. These were left on disk: ${e.dirs.join(`, `)}`}:{state:`none`})}else _({state:`error`,msg:`Cleanup failed: ${t.join(`; `)}`})}else _({state:`none`})}),bt(),St()},Ut=async()=>{if(!N)return;let e=`Start this item over?

This ends its session, and deletes:
- your approval of the plan
- the plan and the item doc (their History keeps every version)
- the item's notes
- comments and replies on the docs

`+(N.docket?.dirs.length?`It also deletes the item's working folders:\n${N.docket.dirs.join(`
`)}\n\n`:``)+`The item and its source text stay. Start then plans it afresh.`;await ht(e,`Start over`)&&(await y(N.slug,async()=>{let e=await h.startOver(N.slug);_(e.length?{state:`error`,msg:`Started over, but cleanup failed: ${e.join(`; `)}`}:{state:`none`})}),bt(),St())},Wt=e=>{k&&h.saveSelection(k,e).then(()=>r(e))},Gt=e=>{let t=g,n=s.some(t=>t.slug===e.slug&&!t.task);return v===e.slug?(0,G.jsx)(`div`,{className:`chat-empty`,children:(0,G.jsx)(`p`,{children:`Ending the item's session…`})}):t.state===`live`?(0,G.jsx)(Bt,{spec:{kind:`chat`,slug:e.slug},onExit:()=>_({state:`ended`})},`chat-${e.slug}-${t.n}`):(0,G.jsxs)(`div`,{className:`chat-empty`,children:[t.state===`opening`&&(0,G.jsx)(`p`,{children:`Starting the item's session…`}),t.state===`error`&&(0,G.jsx)(`p`,{className:`error`,children:t.msg}),t.state===`ended`&&(0,G.jsx)(`p`,{children:`The view detached or the item's session ended.`}),t.state===`none`&&(0,G.jsx)(`p`,{children:`The item's Claude session plans the work in plan mode, builds it once you approve, and keeps the item doc. Submit the item's brief to start its work, or open it here and talk to it. Docket, above, goes back to the orchestrator.`}),t.state!==`opening`&&(0,G.jsx)(`div`,{className:`start-row`,children:(0,G.jsx)(`button`,{className:`primary`,onClick:Vt,children:t.state===`ended`||n?`Reopen session`:`Open session`})}),e.docket?(0,G.jsxs)(`p`,{className:`hint`,children:[`Runs in docket `,(0,G.jsx)(`strong`,{children:p(oe,e.docket.name)}),` · `,(0,G.jsx)(`code`,{children:e.docket.cwd}),e.docket.dirs.length===0&&` · its workspace prepares what it needs (e.g. a worktree) when the session starts`,e.docket.dirs.length>0&&(0,G.jsxs)(G.Fragment,{children:[` `,`with access to`,` `,e.docket.dirs.map((e,t)=>(0,G.jsxs)(`span`,{children:[t?`, `:``,(0,G.jsx)(`code`,{children:e})]},e))]})]}):(0,G.jsx)(`p`,{className:`hint`,children:`Runs in the item's own folder: it is in no docket (its docket is gone).`})]})},P=(e,t)=>{re(e),ie(!t?.answer),we||De()};Et((0,W.useCallback)(()=>P(ut,{answer:!0}),[P]));let Kt=A?N:null,F=ze(ne,Kt),qt=(0,G.jsxs)(`div`,{className:`chat-head`,children:[(0,G.jsx)(`nav`,{className:`crumbs`,"aria-label":`Claude sessions`,children:Ie(F,Kt).map((e,t)=>(0,G.jsxs)(W.Fragment,{children:[t>0&&(0,G.jsx)(`span`,{className:`crumb-sep`,children:`›`}),(0,G.jsx)(`button`,{className:`link crumb ${e.current?`on`:``}`,"aria-current":e.current?`page`:void 0,"aria-label":e.aria,title:e.title,onClick:()=>re(e.target),children:e.label})]},t))}),Kt&&(0,G.jsx)(Mn,{item:Kt,states:s,shown:F,onShow:re}),F.kind===`worker`&&N&&(0,G.jsxs)(G.Fragment,{children:[N.sourceState===`closed`&&(0,G.jsx)(`span`,{className:`badge warn`,children:`closed at source`}),(g.state===`live`||N.session||!!N.docket?.dirs.length)&&g.state!==`opening`&&v!==N.slug&&(0,G.jsx)(`button`,{className:`end-session`,onClick:Ht,title:`End the item's session and delete its working folders`,children:`End session`}),g.state!==`opening`&&v!==N.slug&&(i?.started||i?.doc!=null||g.state===`live`||!!N.session)&&(0,G.jsx)(`button`,{className:`end-session`,onClick:Ut,title:`End the session and forget its plan, doc, notes and comments, to plan the item afresh`,children:`Start over`})]}),F.kind===`task`&&(0,G.jsx)(`button`,{className:`link watch-toggle`,"aria-pressed":b,onClick:()=>ie(e=>!e),title:b?`Type into the session, to answer a dialog`:`Watch the session read-only: no typing, no resizing it`,children:b?`Type`:`Watch`}),(0,G.jsx)(`button`,{className:`link hide-chat`,onClick:De,title:`Hide the Claude panel`,"aria-label":`Hide the Claude panel`,children:`«`})]}),Jt=N&&(0,G.jsxs)(G.Fragment,{children:[n&&(0,G.jsxs)(`div`,{className:`chip`,title:n.text,children:[(0,G.jsxs)(`span`,{children:[`Highlight`,n.heading?` · ${n.heading}`:n.doc.startsWith(`/`)?` · ${n.doc.split(`/`).pop()}`:``,`: “`,n.text.slice(0,80),n.text.length>80?`…`:``,`” — goes with your next message to the item's session`]}),(0,G.jsx)(`button`,{onClick:()=>h.clearSelection(N.slug).then(()=>r(null)),"aria-label":`Clear highlight`,children:`×`})]}),(0,G.jsx)(`div`,{className:`chat-pane`,children:Gt(N)})]}),Yt=Jn(ye,N,be);ke&&je[0]?.key!==Yt.key&&Me(Yn(je,Yt));let Xt=D.ctx?A?N?{loadRoots:()=>h.itemRoots(N.slug),rootsKey:`${N.slug}:${JSON.stringify(N.docket)}`,guardDataDir:!0,bound:!!N.docket}:null:{loadRoots:()=>S?h.docketRoots(be).then(e=>(yt.current=e[0]?.path??null,e)):Promise.resolve([]),rootsKey:`${D.ctx}:${!!S}`,guardDataDir:!1,bound:!0,showInTree:e=>!!yt.current&&Ee(yt.current,e,be?`docket`:`all`)}:null,Zt=_t&&!!Xt,Qt=ke,$t=[];we&&$t.push([`chat`,`${Ne.chat}px`]),$t.push([`viewer`,`minmax(0, 1fr)`]),Zt&&$t.push([`files`,`${Ne.files}px`]);let en=e=>`"${$t.map(([t])=>t===`viewer`?e:t).join(` `)}"`,tn={gridTemplateColumns:$t.map(([,e])=>e).join(` `),gridTemplateRows:Qt?`minmax(0, 1fr) ${Ne.shell}px`:`minmax(0, 1fr)`,gridTemplateAreas:Qt?`${en(`viewer`)} ${en(`shell`)}`:en(`viewer`)},I=Math.max(240,Math.round(window.innerWidth*.6)),nn=D.ctx?dt(D.ctx,e,st,se):`Docket`,rn={canBack:nr(ge),canForward:rr(ge),back:Je,forward:Ye},an=t=>{let{page:n,slug:r,docket:a}=Ve(t);if(r!==null){let t=e.find(e=>e.slug===r);return t?(0,G.jsx)(Te,{slug:t.slug,onFile:at,children:(0,G.jsx)(Cn,{item:t,flow:i,view:m[t.slug],onView:e=>ee(n=>({...n,[t.slug]:e})),states:s,shown:F,onShow:P,onChanged:St,onRestarted:()=>_({state:`live`,n:Date.now()}),code:d.items[t.slug],codeProblem:d.problem})}):(0,G.jsx)(`div`,{className:`placeholder`,children:`This item is no longer in the queue.`})}let o=a===`\0none`?null:a;return(0,G.jsx)(`div`,{className:`page-area`,children:n.kind===`settings`?(0,G.jsx)(kt,{onOpen:et,onFile:at,onSection:Ot}):n.kind===`new-workspace`?(0,G.jsx)(Pt,{onCreated:async e=>{ae(await h.listWorkspaces()),he(e=>e.filter(e=>e!==t)),et({kind:`workspace`,name:e})},onCancel:()=>ct(t)}):n.kind===`new-docket`?(0,G.jsx)(xt,{workspace:n.workspace,onCreated:async e=>{C(await h.listDockets()),he(e=>e.filter(e=>e!==t)),$e(e)},onCancel:()=>ct(t)}):n.kind===`workspace`?(0,G.jsx)(jt,{name:n.name,onOpen:et,onFile:at,onGone:()=>ct(t)}):o?(0,G.jsx)(Dt,{name:o,items:e,onOpen:et,onGone:()=>ct(t)},o):(0,G.jsx)(Lt,{items:e,onOpen:et})})},L=E.map(t=>({id:t,label:dt(t,e,st,se),render:()=>an(t)})),R=e.filter(e=>e.status===`triage`).length,on=e.filter(e=>ve(e.status)).length;return(0,G.jsxs)(`div`,{className:`app`,style:{gridTemplateColumns:Se?`${Ne.queue}px minmax(0, 1fr)`:`0 minmax(0, 1fr)`},children:[(0,G.jsxs)(`div`,{className:`docket-panel`,hidden:!Se,children:[(0,G.jsxs)(`div`,{className:`bar top`,children:[(0,G.jsx)(`strong`,{children:`Docket`}),(0,G.jsx)(`div`,{className:`bar-actions`,children:(0,G.jsx)(`button`,{className:`link new-docket`,"aria-label":`New workspace`,title:`New workspace`,onClick:()=>et({kind:`new-workspace`}),children:`+`})})]}),(0,G.jsx)(nt,{items:e,workspaces:w,dockets:oe,docket:fe,states:s,progress:l,code:d.items,onDocket:$e,workspace:ye.kind===`workspace`?ye.name:null,onWorkspace:e=>et({kind:`workspace`,name:e}),onNewDocket:e=>et({kind:`new-docket`,workspace:e}),home:ye.kind===`home`,selected:A?k:null,onSelect:Qe}),(0,G.jsx)(`div`,{className:`bar bottom`,children:(0,G.jsxs)(`span`,{className:`muted`,children:[R,` to triage · `,on,` active`]})})]}),Se&&(0,G.jsx)(Wn,{area:`docket`,edge:`right`,label:`Resize queue`,size:Ne.queue,min:200,max:I,onResize:Pe(`queue`),onDone:Le}),(0,G.jsxs)(`div`,{className:`main-panel`,children:[(0,G.jsxs)(`div`,{className:`bar top`,children:[(0,G.jsx)(`span`,{className:`bar-title`,title:nn,children:nn}),(0,G.jsx)(`div`,{className:`bar-actions`,children:(0,G.jsx)(`button`,{className:j?`on`:``,onClick:()=>Ke(it),children:`⚙ Settings`})})]}),!j&&(0,G.jsx)(wt,{onOpen:()=>(Nt(`tools`),Ke(`settings`))}),(0,G.jsxs)(`main`,{className:`work`,style:tn,children:[(0,G.jsx)(Oe,{tabs:L,ctx:D.ctx||null,files:Xt,active:D.tab,goto:Re,onActivate:(e,t)=>Ge({ctx:e,tab:t}),onClose:ct,onFileGone:pt,showFiles:_t,nav:rn,onSelect:Wt}),je.map(e=>(0,G.jsx)(`section`,{className:`shell`,"data-shell":e.key,hidden:!ke||e.key!==Yt.key,children:(0,G.jsx)(Bt,{spec:e.spec})},e.key)),Zt&&(0,G.jsx)(Wn,{area:`files`,edge:`left`,label:`Resize files`,size:Ne.files,min:140,max:I,onResize:Pe(`files`),onDone:Le}),Qt&&(0,G.jsx)(Wn,{area:`shell`,edge:`top`,label:`Resize terminal`,size:Ne.shell,min:80,max:Math.max(120,window.innerHeight-240),onResize:Pe(`shell`),onDone:Le}),we&&(0,G.jsx)(Wn,{area:`chat`,edge:`right`,label:`Resize Claude panel`,size:Ne.chat,min:280,max:I,onResize:Pe(`chat`),onDone:Le}),we&&(0,G.jsxs)(`section`,{className:`chat`,children:[qt,(0,G.jsx)(`div`,{className:`chat-pane`,hidden:F.kind!==`orchestrator`,children:(0,G.jsx)(Rt,{children:(0,G.jsx)(sr,{})})}),F.kind===`worker`&&Jt,F.kind===`task`&&(0,G.jsx)(`div`,{className:`chat-pane`,children:(0,G.jsx)(Bt,{spec:{kind:`agent`,agent:F.agent},watch:b,onExit:()=>re({kind:`worker`,slug:F.slug})},`${F.agent}-${b}`)})]})]}),(0,G.jsxs)(`div`,{className:`bar bottom`,children:[(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(lr,{name:`Docket`,on:Se,onClick:Ce,icon:(0,G.jsx)(rt,{})}),(0,G.jsx)(lr,{name:`Claude`,on:we,onClick:De,icon:(0,G.jsx)(Ze,{})})]}),(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(Rn,{update:xe}),(0,G.jsx)(lr,{name:`Files`,on:Zt,onClick:vt,disabled:A&&!N,icon:(0,G.jsx)(We,{})}),(0,G.jsx)(lr,{name:`Terminal`,on:ke,onClick:Ae,icon:(0,G.jsx)(ot,{})})]})]})]}),(0,G.jsx)(Ln,{update:xe})]})}var W,G,mr;function hr(){return(hr=e((()=>{W=d(),le(),w(),Be(),Ye(),at(),je(),xe(),kn(),Fn(),Ct(),Ot(),Ke(),zt(),St(),At(),Tt(),Un(),Mt(),qn(),Xn(),gt(),Ne(),ee(),or(),G=M(),mr={queue:300,files:240,chat:520,shell:220},pr.__docgenInfo={description:``,methods:[],displayName:`App`}})))()}async function K(){await gr(()=>q(pe(window.__shots)).toBe(!0),{timeout:15e3})}var q,J,gr,Y,_r,X,vr,Z,Q,$,yr,br,xr,Sr,Cr,wr,Tr,Er,Dr,Or,kr,Ar,jr,Mr,Nr,Pr,Fr,Ir,Lr,Rr,zr,Br,Vr,Hr,Ur,Wr,Gr,Kr,qr,Jr,Yr,Xr,Zr,Qr,$r,ei,ti,ni,ri,ii;function ai(){return(ai=e((()=>{hr(),te(),ce(),le(),{expect:q,userEvent:J,waitFor:gr,within:Y}=__STORYBOOK_MODULE_TEST__,_r={title:`Screens/App`,component:pr,parameters:{docs:{description:{component:`The whole app against the fake backend: what you see in Docket, with scripted Claude sessions.`}}}},X=e=>({demo:e}),vr=()=>void D(`items-changed`),Z={"docket.docket":`web-app`},Q=`~/.docket/sessions/orchestrator`,$=`web-app-00000000019c`,yr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),b()]}})},br={parameters:X({state:e=>void(e.trust={path:e.trust.path,state:`untrusted`,by:null}),storage:Z}),play:async({canvasElement:e})=>{await Y(e).findByText(`Trust ~/.docket in Claude?`)}},xr={parameters:X({state:e=>void(e.trust={path:e.trust.path,state:`untrusted`,by:null}),storage:Z,transcripts:{trust:[k(`/Users/demo/.docket`)]}}),play:async({canvasElement:e})=>{await J.click(await Y(e).findByText(`Open Claude in ~/.docket`)),await K()}},Sr=e=>{let t=y(e,`Bump vite`),n=y(e,`Dark mode`),r=y(e,`README`);return{"agent:dk-orchestrator":[C(Q),ae(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),T(`docket - get_focus`),E(`docket: "web-app", item: null`),T(`docket - list_items`,`docket: "web-app", status: "triage"`),E(`2 items: #409 Dark mode for the settings pages, #405 Bump vite`),T(`docket - tag_item`,`docket: "web-app", slug: "${t}", tags: {"area": "deps"}`,e=>{u(e,t,{area:`deps`}),v(e,t,`todo`),vr()}),E(`Tagged #405 area=deps; status todo`),T(`docket - tag_item`,`docket: "web-app", slug: "${n}", tags: {"area": "ui", "review": "me"}`,e=>{u(e,n,{area:`ui`,review:`me`}),v(e,n,`todo`),vr()}),E(`Tagged #409 area=ui, review=me; status todo`),T(`docket - set_item_status`,`docket: "web-app", slug: "${r}", status: "done"`,e=>{v(e,r,`done`),vr()}),E(`#377 is done`),O(`Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done.`),b()]}},Cr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),ae(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),b()]}}),play:async()=>K()},wr={parameters:X({storage:Z,transcripts:Sr}),play:async({canvasElement:e})=>{await K();let t=Y(e);await gr(()=>q(t.queryByText(`README: local setup is out of date`)).toBeNull())}},Tr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),ae(`We don't review design-system PRs here any more. Delete that docket.`),T(`docket - list_dockets`,``),E(`web-app (github, every 5m)
design-reviews (github, paused)
api (github, every 5m)`),_e(`docket - delete_docket`,`name: "design-reviews"`)]}}),play:async()=>K()},Er={parameters:X({storage:{...Z,"docket.files":`1`},transcripts:e=>{let t=y(e,`Checkout`);return{"agent:dk-orchestrator":[C(Q),b()],[`chat:${t}`]:[C(`~/.docket/workspaces/web-app/worktrees/${t}`),ae(`Review this PR. Anything missing before it merges?`),T(`Read`,`src/cart.ts`),E(`Read 4 lines`),O(`The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes.`),T(`docket - tag_item`,`tags: {"needs": "test"}`,e=>{u(e,t,{needs:`test`}),vr()}),E(`Tagged this item needs=test`),O("I tagged the item `needs=test`. Want me to write the test in the worktree?"),b()],[`shell:${t}`]:[S(`web-app/worktrees/${t.slice(-6)}`,`git log --oneline -3`,`a1f3c9e Restore the cart after re-login
7be21d0 Save the cart per user
5c0d4aa Merge main`),S(`web-app/worktrees/${t.slice(-6)}`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await gr(()=>q(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await J.click(await t.findByRole(`button`,{name:/Sessions/})),q(await t.findByRole(`button`,{name:/Worker/})).toBeTruthy(),await K(),await t.findByText(`needs=test`)}},Dr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===$&&!e.task?{...e,status:`blocked`,kind:`permission`,msg:`Bash(npm test -- cart)`}:e)},transcripts:e=>{let t=y(e,`Checkout`);return{"agent:dk-orchestrator":[C(Q),b()],[`chat:${t}`]:[C(`~/.docket/workspaces/web-app/worktrees/${t}`),T(`Edit`,`src/cart.ts`),E(`Updated src/cart.ts with 6 additions`),O(`Run the cart tests`),_e(`Bash`,`npm test -- cart`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Needs you`),await t.findByText(`No, keep building sends them once Claude stops`),q(t.queryByRole(`button`,{name:/^Submit/})).toBeNull(),q(t.queryByRole(`button`,{name:`Answer`})).toBeNull(),await K()}},Or={parameters:Dr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),q(e.querySelector(`.needs-you`)?.textContent).toContain(`npm test`),await J.click(await t.findByRole(`button`,{name:`Docket chat`})),await J.click(await t.findByRole(`button`,{name:`Answer`})),await gr(()=>q(t.queryByRole(`button`,{name:`Answer`})).toBeNull()),await K()}},kr={parameters:X({storage:Z,state:e=>{let t=y(e,`Checkout`);e.agents.push({agent:`dk-${t}-build`,slug:t,task:`build`,status:`blocked`,kind:`permission`,msg:`Bash(gh api repos/acme/web-app/issues/412/timeline)`})},grids:e=>({[`agent:dk-${y(e,`Checkout`)}-build`]:{cols:200,rows:120}}),transcripts:e=>{let t=y(e,`Checkout`);return{"agent:dk-orchestrator":[C(Q),b()],[`agent:dk-${t}-build`]:[C(`~/.docket/workspaces/web-app/worktrees/${t}`),T(`Read`,`src/cart.ts`),E(Array.from({length:90},(e,t)=>`${String(t+1).padStart(3)}  // cart.ts line ${t+1}`).join(`
`)),O(`Look for existing PRs on the issue`),_e(`Bash`,`gh api repos/acme/web-app/issues/412/timeline`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await J.click(await t.findByRole(`button`,{name:/build/})),await t.findByRole(`button`,{name:`build`}),await K();let n=()=>e.querySelector(`section.chat .term.watch`);await gr(()=>q(n().scrollTop).toBeGreaterThan(0))}},Ar={parameters:kr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await J.click(await t.findByRole(`button`,{name:/build/})),await J.click(await t.findByRole(`button`,{name:`Type`})),await t.findByRole(`button`,{name:`Watch`}),await gr(()=>q(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await K()}},jr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},transcripts:e=>{let t=y(e,`Checkout`);return{"agent:dk-orchestrator":[C(Q),ae(`Where is this one at? Ask it to add a test for the expired-token path.`),T(`docket - get_focus`),E(`docket: "web-app", item: "${t}" (Checkout: keep the cart when the session expires, in progress)`),T(`docket - message_item`,`docket: "web-app", slug: "${t}", text: "Add a test for the expired-token path."`),E(`sent: "${t}"`),O(`It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it.`),b()]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`Docket chat`})),await K()}},Mr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Dark mode for the settings pages`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await t.findByRole(`button`,{name:`Open session`}),await t.findByRole(`button`,{name:`Open the session in the Claude panel`}),await t.findByRole(`button`,{name:`Submit brief`})}},Nr={parameters:X({state:e=>void(e.endPending=!0),storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`End session`})),await t.findByText(`Ending the item's session…`),q(t.queryByRole(`button`,{name:/(re)?open session|end session|start over/i})).toBeNull()}},Pr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await gr(()=>q(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()),await J.click(await t.findByRole(`button`,{name:`End session`})),await t.findByRole(`button`,{name:/(Re)?open session/i}),q(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()}},Fr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await J.click(await t.findByRole(`button`,{name:`Start over`})),await t.findByRole(`button`,{name:`Submit brief`}),await gr(()=>q(t.queryByText(`Checkout keeps the cart across expired sessions`)).toBeNull()),q(t.queryByRole(`button`,{name:`Start over`})).toBeNull()}},Ir={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByText(/Claude starts planning when you submit the brief/),await t.findByRole(`button`,{name:`Submit brief`})}},Lr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`brief`})},state:e=>{let t=e.flows[$];Object.assign(t,{plan:null,planSeen:null,mode:null,doc:null,seen:null,accepted:!1}),t.brief=`${t.briefSubmitted??``}\n## Also\n\nShow a notice when the cart was restored, so people know why it's there.\n`}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Changed since you submitted it.`),await t.findByRole(`button`,{name:`Submit brief`}),(await t.findByText(/Show a notice when the cart was restored/)).scrollIntoView({block:`center`})}},Rr={parameters:X({storage:{"docket.docket":`api`,"docket.views":JSON.stringify({"api-000000000058":`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await t.findByText(/is waiting for you/),await t.findByText(`Plan: rate-limit the public search endpoint`),await t.findByRole(`button`,{name:`Yes, auto-accept edits`})}},zr={parameters:Rr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await J.click(await t.findByRole(`button`,{name:`Reply`})),await J.type(await t.findByPlaceholderText(`Reply…`),`Keep partner limits for a follow-up.`),await J.click(await t.findByRole(`button`,{name:`Add`})),await t.findByText(`No, keep planning sends them`),await J.click(await t.findByRole(`button`,{name:`Other ways to approve the plan`})),await t.findByRole(`menuitem`,{name:/Yes, manually approve edits/}),await t.findByRole(`menuitem`,{name:/No, keep planning/})}},Br={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/You approved the plan: Claude builds it and auto-accepts edits/)}},Vr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await t.findByText(/Claude is building the plan/)}},Hr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===$?{...e,status:`idle`}:e),e.flows[$].docEdited=!0}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/review what it built/),await J.click(await t.findByRole(`button`,{name:`Other ways to finish the review`})),await t.findByRole(`menuitem`,{name:/No, keep building/})}},Ur={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},state:e=>{let t=e.items.find(e=>e.slug===$).docket.dirs[0];e.files[`${t}/src/cart.ts`]=`${`// Saved carts.
`.repeat(80)}${e.files[`${t}/src/cart.ts`]}`,e.flows[$].doc+=`\n## Evidence\n| Criterion | Where |\n| --- | --- |\n| The cart is restored | [\`cart.ts:81\`](${t}/src/cart.ts#L81) |\n| The tests pass | [notes/test-runs.md](notes/test-runs.md) |\n`}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`link`,{name:`notes/test-runs.md`})),await t.findByText(/Can't open notes\/test-runs\.md/)}},Wr={parameters:Ur.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`link`,{name:`cart.ts:81`})),await t.findByText(/restoreCart/)}},Gr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`History`})),await J.click(await t.findByText(`Started the build notes`)),await t.findByRole(`button`,{name:`Restore this version`})}},Kr={parameters:Rr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await J.click(await t.findByRole(`button`,{name:`History`})),await J.click(await t.findByText(`Edited the plan`)),await t.findByRole(`button`,{name:`Restore this version`})}},qr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`));let n=(await t.findByText(/I've gone with 7 days/)).closest(`.thread`);await J.click(Y(n).getByRole(`button`,{name:`Reply`})),await J.type(Y(n).getByPlaceholderText(`Reply…`),`14 days: people come back after a fortnight.`),await J.click(Y(n).getByRole(`button`,{name:`Add`})),await t.findByText(`2 unsent comments`)}},Jr={parameters:X({storage:{...Z,"docket.files":`1`,"docket.settings.section":`tools`,"docket.openTabs":JSON.stringify([`settings`]),"docket.activeTab":`settings`},transcripts:{"agent:dk-orchestrator":[C(Q),b()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`agents`)),await J.click(await t.findByText(`build`)),await J.click(await t.findByText(`AGENTS.md`));let n=e=>t.findByText((t,n)=>!!n?.classList.contains(`cm-line`)&&e.test(n.textContent??``));await n(/^name: build$/),await n(/^description: Works on the item in its workspace with you/),await t.findByText(`settings.json`)}},Yr={parameters:X({storage:Z,state:e=>{Object.assign(e.tools.find(e=>e.name===`hc`),{path:null,version:null,problem:`Not found on PATH`})},transcripts:{"agent:dk-orchestrator":[C(Q),b()]}}),play:async({canvasElement:e})=>{await Y(e).findByRole(`alert`),await K()}},Xr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),ae(`Write a source plugin for Linear issues assigned to me, and turn it on.`),T(`Write`,`~/.docket/source-plugins/linear/plugin.py`),E(`Wrote 64 lines`),O("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets `LINEAR_API_KEY`."),_e(`docket - enable_plugin`,`id: "linear"`)]}}),play:async({canvasElement:e})=>{await J.click(await Y(e).findByText(`⚙ Settings`)),await K()}},Zr={parameters:X({storage:{...Z,"docket.openTabs":JSON.stringify([`docket:web-app`,`workspace:web-app`]),"docket.activeTab":`workspace:web-app`}})},Qr={parameters:X({storage:{...Z,"docket.openTabs":JSON.stringify([`docket:web-app`,`workspace:design-system`]),"docket.activeTab":`workspace:design-system`}})},$r={parameters:X({state:e=>{e.items=[],e.dockets=[],e.workspaces=[]},transcripts:{"agent:dk-orchestrator":[C(Q),ae(`Set up ~/work/web-app, with its PRs.`),T(`docket - create_workspace`,`title: "Web app", folder: "~/work/web-app"`,e=>{e.workspaces.push(s(`web-app`,{title:`Web app`})),D(`dockets-changed`)}),E(`Made workspace "web-app"`),T(`docket - create_docket`,`workspace: "web-app", title: "Web PRs", plugin: "github", config: { repo: "acme/web-app" }`,e=>{e.dockets.push(n(`web-app`,`web-prs`,{repo:`acme/web-app`,query:`is:pr`},{title:`Web PRs`})),D(`dockets-changed`)}),E(`Made docket "web-prs"`),O("Workspace `Web app` works in ~/work/web-app, and docket `Web PRs` is bringing in the repo's pull requests."),b()]}}),play:async()=>K()},ei={parameters:X({state:e=>{e.update={state:`available`,commit:`9f1c2ab`,count:7,titles:[`Show why a session needs you, and Answer the one that's waiting`,`Plan in Claude's plan mode`,`Track an item as Brief, Plan, Review`,`Show the worker plan as a graph`,`Make the worker plan data`]}},storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),b()]}})},ti={...ei,play:async({canvasElement:e})=>{let t=await Y(e).findByRole(`status`,{name:`Update available`});await J.click(Y(t).getByRole(`button`,{name:`Update`})),await Y(e).findByRole(`status`,{name:`Updating Docket`})}},ni={...ei,play:async({canvasElement:e})=>{await J.click(await Y(e).findByRole(`button`,{name:`Later`})),await Y(e).findByRole(`button`,{name:`Update`})}},ri={parameters:X({state:e=>{e.update={state:`failed`,commit:`9f1c2ab`,message:"==> Building the app\nerror[E0425]: cannot find value `stor` in this scope\n  --> src/app.rs:228:5\nerror: could not compile `docket` (lib) due to 1 previous error",log:`/Users/me/Library/Application Support/dev.docket.app/update.log`}},storage:Z,transcripts:{"agent:dk-orchestrator":[C(Q),b()]}})},ii=`DocketOverview.TrustDocketFolder.TrustDocketFolderOpen.OrchestratorTriageBefore.OrchestratorTriageAfter.DeleteDocketApproval.ItemSession.ItemSessionDialog.ItemAnswer.ItemOldSession.ItemOldSessionType.OrchestratorOnItem.ItemNoSession.ItemEndingSession.ItemEndSession.ItemStartOver.ItemNotStarted.ItemBriefChanged.ItemPlan.ItemPlanApprovals.ItemPlanRunning.ItemDoc.ItemReview.ItemDocLinks.ItemDocLinkOpened.ItemDocHistory.ItemPlanHistory.ItemFlowThreads.AgentFiles.SetupNeeded.Settings.WorkspacePage.WorkspaceError.Empty.UpdateAvailable.Updating.UpdateFolded.UpdateFailed`.split(`.`),yr.parameters={...yr.parameters,docs:{...yr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...yr.parameters?.docs?.source},description:{story:`A docket with nothing playing yet: the orchestrator, the app-wide chat, has just started.`,...yr.parameters?.docs?.description}}},br.parameters={...br.parameters,docs:{...br.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => void (s.trust = {
      path: s.trust.path,
      state: "untrusted",
      by: null
    }),
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    await within(canvasElement).findByText("Trust ~/.docket in Claude?");
  }
}`,...br.parameters?.docs?.source},description:{story:`A new install: Claude doesn't trust the Docket folder yet, so the panel offers to trust it once.`,...br.parameters?.docs?.description}}},xr.parameters={...xr.parameters,docs:{...xr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => void (s.trust = {
      path: s.trust.path,
      state: "untrusted",
      by: null
    }),
    storage: WEB,
    transcripts: {
      trust: [trustDialog("/Users/demo/.docket")]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    await userEvent.click(await within(canvasElement).findByText("Open Claude in ~/.docket"));
    await transcriptsDone();
  }
}`,...xr.parameters?.docs?.source},description:{story:`Trusting it: Claude itself opens in the Docket folder, and the user answers its own question.`,...xr.parameters?.docs?.description}}},Cr.parameters={...Cr.parameters,docs:{...Cr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...Cr.parameters?.docs?.source},description:{story:`Before: the orchestrator is asked to triage the docket shown.`,...Cr.parameters?.docs?.description}}},wr.parameters={...wr.parameters,docs:{...wr.parameters?.docs,source:{originalSource:`{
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
}`,...wr.parameters?.docs?.source},description:{story:`After: it asked what's shown, tagged the PRs and closed the issue through Docket's MCP server; the
queue followed.`,...wr.parameters?.docs?.description}}},Tr.parameters={...Tr.parameters,docs:{...Tr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("We don't review design-system PRs here any more. Delete that docket."), toolCall("docket - list_dockets", ""), result("web-app (github, every 5m)\\ndesign-reviews (github, paused)\\napi (github, every 5m)"), approval("docket - delete_docket", 'name: "design-reviews"')]
    }
  }),
  play: async () => transcriptsDone()
}`,...Tr.parameters?.docs?.source},description:{story:"The orchestrator asks before deleting a docket (`delete_docket` needs approval).",...Tr.parameters?.docs?.description}}},Er.parameters={...Er.parameters,docs:{...Er.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1"
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`chat:\${slug}\`]: [welcome(\`~/.docket/workspaces/web-app/worktrees/\${slug}\`), you("Review this PR. Anything missing before it merges?"), toolCall("Read", "src/cart.ts"), result("Read 4 lines"), say("The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes."), toolCall("docket - tag_item", 'tags: {"needs": "test"}', st => {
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
}`,...Er.parameters?.docs?.source},description:{story:`Selecting an item shows its worker in the Claude panel, a chat about the item (here tagging its
own item); the breadcrumb goes back to Docket. Sessions in the panel header lists the item's sessions.`,...Er.parameters?.docs?.description}}},Dr.parameters={...Dr.parameters,docs:{...Dr.parameters?.docs,source:{originalSource:`{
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
        [\`chat:\${slug}\`]: [welcome(\`~/.docket/workspaces/web-app/worktrees/\${slug}\`), toolCall("Edit", "src/cart.ts"), result("Updated src/cart.ts with 6 additions"), say("Run the cart tests"), approval("Bash", "npm test -- cart")]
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
}`,...Dr.parameters?.docs?.source},description:{story:`Claude, building, waits on a tool-use dialog in the item's own session: the header says why, and
the panel shows the session, ready to answer. A comment you added meanwhile stays queued:
"No, keep building" sends it once Claude stops.`,...Dr.parameters?.docs?.description}}},Or.parameters={...Or.parameters,docs:{...Or.parameters?.docs,source:{originalSource:`{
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
}`,...Or.parameters?.docs?.source},description:{story:`The same session while you're in the Docket chat: the item's row says "needs you" and why, and
the item's Answer brings its session back to the panel, to answer the dialog.`,...Or.parameters?.docs?.description}}},kr.parameters={...kr.parameters,docs:{...kr.parameters?.docs,source:{originalSource:`{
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
        [\`agent:dk-\${slug}-build\`]: [welcome(\`~/.docket/workspaces/web-app/worktrees/\${slug}\`), toolCall("Read", "src/cart.ts"), result(Array.from({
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
}`,...kr.parameters?.docs?.source},description:{story:"A session from before an item had one session (`-plan`, `-build`), still listed under the item's\nSessions until you end the item. Picked, the panel shows it read-only (Docket › item › build). Its\ngrid is much taller than the panel (a big terminal drove it last); the view follows Claude's\ncursor, so the question shows.",...kr.parameters?.docs?.description}}},Ar.parameters={...Ar.parameters,docs:{...Ar.parameters?.docs,source:{originalSource:`{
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
}`,...Ar.parameters?.docs?.source},description:{story:`The same old session typed into, to answer its dialog: Type swaps herdr-core's read-only observer
for the terminal. Watch switches back.`,...Ar.parameters?.docs?.description}}},jr.parameters={...jr.parameters,docs:{...jr.parameters?.docs,source:{originalSource:`{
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
}`,...jr.parameters?.docs?.source},description:{story:`On an item, Docket in the breadcrumb goes back to the orchestrator, which knows which item "this"
is and passes the item's worker a message.`,...jr.parameters?.docs?.description}}},Mr.parameters={...Mr.parameters,docs:{...Mr.parameters?.docs,source:{originalSource:`{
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
}`,...Mr.parameters?.docs?.source},description:{story:`An item not started yet, its Sessions menu open: no sessions yet. Submit the brief in the tab, or
open the worker in the panel first.`,...Mr.parameters?.docs?.description}}},Nr.parameters={...Nr.parameters,docs:{...Nr.parameters?.docs,source:{originalSource:`{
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
}`,...Nr.parameters?.docs?.source},description:{story:`While a session is ending (deleting its folders takes a while), the panel says so and offers
nothing for it: no Open, End session or Start over.`,...Nr.parameters?.docs?.description}}},Pr.parameters={...Pr.parameters,docs:{...Pr.parameters?.docs,source:{originalSource:`{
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
}`,...Pr.parameters?.docs?.source},description:{story:`Ending a started item's session keeps the item where it was: no Submit brief again, and Open
session picks it up.`,...Pr.parameters?.docs?.description}}},Fr.parameters={...Fr.parameters,docs:{...Fr.parameters?.docs,source:{originalSource:`{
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
}`,...Fr.parameters?.docs?.source},description:{story:`Start over: the worker's doc, notes and threads go after the confirm, and the brief, with Submit
brief, comes back.`,...Fr.parameters?.docs?.description}}},Ir.parameters={...Ir.parameters,docs:{...Ir.parameters?.docs,source:{originalSource:`{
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
}`,...Ir.parameters?.docs?.source},description:{story:`The item tab before any work: the brief, started from the PR's description, with Edit and
Submit brief, which starts the item's worker.`,...Ir.parameters?.docs?.description}}},Lr.parameters={...Lr.parameters,docs:{...Lr.parameters?.docs,source:{originalSource:`{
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
}`,...Lr.parameters?.docs?.source},description:{story:`The brief of an item Claude is still planning, edited since it was submitted: the change is
marked, and Submit brief sends the session only that. Once there's a plan, the brief is read-only.`,...Lr.parameters?.docs?.description}}},Rr.parameters={...Rr.parameters,docs:{...Rr.parameters?.docs,source:{originalSource:`{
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
}`,...Rr.parameters?.docs?.source},description:{story:`The plan, waiting for you: what Claude presented in plan mode, with its new line marked and your
thread on it. The main button, "Yes, auto-accept edits", approves it with Claude's first choice; Review stays locked until you do.`,...Rr.parameters?.docs?.description}}},zr.parameters={...zr.parameters,docs:{...zr.parameters?.docs,source:{originalSource:`{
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
}`,...zr.parameters?.docs?.source},description:{story:`The approve button's other choices: Claude Code's own plan approval options, in its words. With
an unsent reply on the plan, "No, keep planning" sends it, in place of the comments' Submit.`,...zr.parameters?.docs?.description}}},Br.parameters={...Br.parameters,docs:{...Br.parameters?.docs,source:{originalSource:`{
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
}`,...Br.parameters?.docs?.source},description:{story:`An approved plan: Claude builds it in the mode you chose, and Review is open.`,...Br.parameters?.docs?.description}}},Vr.parameters={...Vr.parameters,docs:{...Vr.parameters?.docs,source:{originalSource:`{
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
}`,...Vr.parameters?.docs?.source},description:{story:`Building: Plan is done and Review is current, "Building" while Claude works. The item doc shows
what was built so far, new since you looked, and a question waiting.`,...Vr.parameters?.docs?.description}}},Hr.parameters={...Hr.parameters,docs:{...Hr.parameters?.docs,source:{originalSource:`{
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
}`,...Hr.parameters?.docs?.source},description:{story:`Claude stopped building: what it built waits for you. Accept it, or comment on it or edit it and
keep building; "No, keep building" sends your edits and comments.`,...Hr.parameters?.docs?.description}}},Ur.parameters={...Ur.parameters,docs:{...Ur.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    },
    state: s => {
      const dir = s.items.find(i => i.slug === CHECKOUT)!.docket!.dirs[0];
      s.files[\`\${dir}/src/cart.ts\`] = \`\${"// Saved carts.\\n".repeat(80)}\${s.files[\`\${dir}/src/cart.ts\`]}\`;
      s.flows[CHECKOUT].doc += \`\\n## Evidence\\n| Criterion | Where |\\n| --- | --- |\\n| The cart is restored | [\\\`cart.ts:81\\\`](\${dir}/src/cart.ts#L81) |\\n| The tests pass | [notes/test-runs.md](notes/test-runs.md) |\\n\`;
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    // This demo has no such note: the doc says so and stays.
    await userEvent.click(await c.findByRole("link", {
      name: "notes/test-runs.md"
    }));
    await c.findByText(/Can't open notes\\/test-runs\\.md/);
  }
}`,...Ur.parameters?.docs?.source},description:{story:`Claude's doc cites code and its notes: a link to a file opens it in a tab, at its line.`,...Ur.parameters?.docs?.description}}},Wr.parameters={...Wr.parameters,docs:{...Wr.parameters?.docs,source:{originalSource:`{
  parameters: ItemDocLinks.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("link", {
      name: "cart.ts:81"
    }));
    await c.findByText(/restoreCart/);
  }
}`,...Wr.parameters?.docs?.source},description:{story:`The file a doc's link opened, at the line it named.`,...Wr.parameters?.docs?.description}}},Gr.parameters={...Gr.parameters,docs:{...Gr.parameters?.docs,source:{originalSource:`{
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
}`,...Gr.parameters?.docs?.source},description:{story:`The item doc's history, from History on the Review step: every version with who made it; an older
one shown against the current doc, ready to restore as a new version.`,...Gr.parameters?.docs?.description}}},Kr.parameters={...Kr.parameters,docs:{...Kr.parameters?.docs,source:{originalSource:`{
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
}`,...Kr.parameters?.docs?.source},description:{story:`The plan doc has its own history: each version Claude wrote or you edited, shown against the
current plan, ready to restore.`,...Kr.parameters?.docs?.description}}},qr.parameters={...qr.parameters,docs:{...qr.parameters?.docs,source:{originalSource:`{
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
}`,...qr.parameters?.docs?.source},description:{story:`Threads beside the item doc in every state; replying to Claude's question queues it until "No,
keep building" sends it, once Claude stops.`,...qr.parameters?.docs?.description}}},Jr.parameters={...Jr.parameters,docs:{...Jr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1",
      "docket.settings.section": "tools",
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
    await userEvent.click(await c.findByText("build"));
    await userEvent.click(await c.findByText("AGENTS.md"));
    // CodeMirror renders only the lines in view and splits each line into highlight spans, so match
    // whole lines near the top: the prompt body is out of view.
    const line = (re: RegExp) => c.findByText((_, el) => !!el?.classList.contains("cm-line") && re.test(el.textContent ?? ""));
    await line(/^name: build$/);
    await line(/^description: Works on the item in its workspace with you/);
    await c.findByText("settings.json");
  }
}`,...Jr.parameters?.docs?.source},description:{story:`An agent, open from the file tree to edit: a Claude Code subagent file, with Claude settings beside it.`,...Jr.parameters?.docs?.description}}},Yr.parameters={...Yr.parameters,docs:{...Yr.parameters?.docs,source:{originalSource:`{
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
}`,...Yr.parameters?.docs?.source},description:{story:`hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings.`,...Yr.parameters?.docs?.description}}},Xr.parameters={...Xr.parameters,docs:{...Xr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Write a source plugin for Linear issues assigned to me, and turn it on."), toolCall("Write", "~/.docket/source-plugins/linear/plugin.py"), result("Wrote 64 lines"), say("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets \`LINEAR_API_KEY\`."), approval("docket - enable_plugin", 'id: "linear"')]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    await userEvent.click(await within(canvasElement).findByText("⚙ Settings"));
    await transcriptsDone();
  }
}`,...Xr.parameters?.docs?.source},description:{story:`Settings, with the orchestrator still in the panel: it wrote a plugin and asks before enabling it.`,...Xr.parameters?.docs?.description}}},Zr.parameters={...Zr.parameters,docs:{...Zr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "workspace:web-app"]),
      "docket.activeTab": "workspace:web-app"
    }
  })
}`,...Zr.parameters?.docs?.source},description:{story:`A workspace's page, with its dockets.`,...Zr.parameters?.docs?.description}}},Qr.parameters={...Qr.parameters,docs:{...Qr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "workspace:design-system"]),
      "docket.activeTab": "workspace:design-system"
    }
  })
}`,...Qr.parameters?.docs?.source},description:{story:`A workspace whose folder is gone.`,...Qr.parameters?.docs?.description}}},$r.parameters={...$r.parameters,docs:{...$r.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.items = [];
      s.dockets = [];
      s.workspaces = [];
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Set up ~/work/web-app, with its PRs."), toolCall("docket - create_workspace", 'title: "Web app", folder: "~/work/web-app"', st => {
        st.workspaces.push(workspace("web-app", {
          title: "Web app"
        }));
        void emit("dockets-changed");
      }), result('Made workspace "web-app"'), toolCall("docket - create_docket", 'workspace: "web-app", title: "Web PRs", plugin: "github", config: { repo: "acme/web-app" }', st => {
        st.dockets.push(docket("web-app", "web-prs", {
          repo: "acme/web-app",
          query: "is:pr"
        }, {
          title: "Web PRs"
        }));
        void emit("dockets-changed");
      }), result('Made docket "web-prs"'), say("Workspace \`Web app\` works in ~/work/web-app, and docket \`Web PRs\` is bringing in the repo's pull requests."), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...$r.parameters?.docs?.source},description:{story:`Nothing yet: the first-run state. The orchestrator is already there to make the first workspace.`,...$r.parameters?.docs?.description}}},ei.parameters={...ei.parameters,docs:{...ei.parameters?.docs,source:{originalSource:`{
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
}`,...ei.parameters?.docs?.source},description:{story:"Something landed on `main`: the popup that offers it.",...ei.parameters?.docs?.description}}},ti.parameters={...ti.parameters,docs:{...ti.parameters?.docs,source:{originalSource:`{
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
}`,...ti.parameters?.docs?.source},description:{story:`The update is building, after a click on Update.`,...ti.parameters?.docs?.description}}},ni.parameters={...ni.parameters,docs:{...ni.parameters?.docs,source:{originalSource:`{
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
}`,...ni.parameters?.docs?.source},description:{story:`Later folds the popup into a button in the bottom bar.`,...ni.parameters?.docs?.description}}},ri.parameters={...ri.parameters,docs:{...ri.parameters?.docs,source:{originalSource:`{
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
}`,...ri.parameters?.docs?.source},description:{story:`The new commit didn't build; the app you had keeps running.`,...ri.parameters?.docs?.description}}}})))()}ai();export{Jr as AgentFiles,Tr as DeleteDocketApproval,yr as DocketOverview,$r as Empty,Or as ItemAnswer,Lr as ItemBriefChanged,Vr as ItemDoc,Gr as ItemDocHistory,Wr as ItemDocLinkOpened,Ur as ItemDocLinks,Pr as ItemEndSession,Nr as ItemEndingSession,qr as ItemFlowThreads,Mr as ItemNoSession,Ir as ItemNotStarted,kr as ItemOldSession,Ar as ItemOldSessionType,Rr as ItemPlan,zr as ItemPlanApprovals,Kr as ItemPlanHistory,Br as ItemPlanRunning,Hr as ItemReview,Er as ItemSession,Dr as ItemSessionDialog,Fr as ItemStartOver,jr as OrchestratorOnItem,wr as OrchestratorTriageAfter,Cr as OrchestratorTriageBefore,Xr as Settings,Yr as SetupNeeded,br as TrustDocketFolder,xr as TrustDocketFolderOpen,ei as UpdateAvailable,ri as UpdateFailed,ni as UpdateFolded,ti as Updating,Qr as WorkspaceError,Zr as WorkspacePage,ii as __namedExportsOrder,_r as default};