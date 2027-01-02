import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{G as t,H as n,U as r}from"./iframe--T7eWaK9.js";import{t as i}from"./jsx-runtime-DclU3Yl9.js";import{n as a,r as o}from"./Queue-DPluliDV.js";var s,c,l,u,d,f,p,m,h,g,_;function v(){return(v=e((()=>{o(),r(),s=i(),{fn:c}=__STORYBOOK_MODULE_TEST__,l={title:`Components/Queue`,component:a,decorators:[e=>(0,s.jsx)(`div`,{style:{width:320,height:`100vh`,display:`flex`,flexDirection:`column`},children:e()})],args:{onDocket:c(),onSelect:c(),home:!0,selected:null},parameters:{docs:{description:{component:`The docket panel's queue: every docket as a foldable group of its items.`}}}},u=n(),d={args:{items:u.items,dockets:u.dockets,docket:`web-app`}},f={args:{items:u.items,dockets:u.dockets,docket:`web-app`,home:!1,selected:t(u,`Checkout`)}},p={args:{items:u.items,dockets:u.dockets,docket:`web-app`,states:[{agent:`dk-checkout`,slug:t(u,`Checkout`),status:`blocked`,kind:`permission`,msg:`Bash(npm test -- cart)`},{agent:`dk-rate-limit`,slug:t(u,`Rate-limit`),status:`blocked`,kind:`question`}]}},m=(e={})=>({started:!0,briefSubmitted:!0,plan:!0,doc:!1,approved:!1,accepted:!1,...e}),h={args:{items:u.items,dockets:u.dockets,docket:`web-app`,progress:{[t(u,`Checkout`)]:m({approved:!0}),[t(u,`Rate-limit`)]:m(),[t(u,`Search results`)]:m({approved:!0,doc:!0}),[t(u,`README`)]:m({approved:!0,doc:!0,accepted:!0})},states:[{agent:`dk-checkout`,slug:t(u,`Checkout`),status:`working`}]}},g={args:{items:[],dockets:[],docket:``}},_=[`Docket`,`ItemSelected`,`NeedsYou`,`Attention`,`Empty`],d.parameters={...d.parameters,docs:{...d.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    dockets: s.dockets,
    docket: "web-app"
  }
}`,...d.parameters?.docs?.source}}},f.parameters={...f.parameters,docs:{...f.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    dockets: s.dockets,
    docket: "web-app",
    home: false,
    selected: slugOf(s, "Checkout")
  }
}`,...f.parameters?.docs?.source},description:{story:"An item picked: its tags, `edit tags` and its status.",...f.parameters?.docs?.description}}},p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    dockets: s.dockets,
    docket: "web-app",
    states: [{
      agent: "dk-checkout",
      slug: slugOf(s, "Checkout"),
      status: "blocked",
      kind: "permission",
      msg: "Bash(npm test -- cart)"
    }, {
      agent: "dk-rate-limit",
      slug: slugOf(s, "Rate-limit"),
      status: "blocked",
      kind: "question"
    }]
  }
}`,...p.parameters?.docs?.source},description:{story:`Items whose session waits on a dialog: a "needs you" line on each, with Claude's reason.`,...p.parameters?.docs?.description}}},h.parameters={...h.parameters,docs:{...h.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    dockets: s.dockets,
    docket: "web-app",
    progress: {
      [slugOf(s, "Checkout")]: progress({
        approved: true
      }),
      [slugOf(s, "Rate-limit")]: progress(),
      [slugOf(s, "Search results")]: progress({
        approved: true,
        doc: true
      }),
      [slugOf(s, "README")]: progress({
        approved: true,
        doc: true,
        accepted: true
      })
    },
    states: [{
      agent: "dk-checkout",
      slug: slugOf(s, "Checkout"),
      status: "working"
    }]
  }
}`,...h.parameters?.docs?.source},description:{story:`Each item's attention status, from its docs and its sessions: running, needs you (a dialog, or
a plan to approve), ready to verify, blocked externally (accepted, waiting on GitHub). Items
not started show none, and done ones only their status.`,...h.parameters?.docs?.description}}},g.parameters={...g.parameters,docs:{...g.parameters?.docs,source:{originalSource:`{
  args: {
    items: [],
    dockets: [],
    docket: ALL_DOCKETS
  }
}`,...g.parameters?.docs?.source}}}})))()}v();export{h as Attention,d as Docket,g as Empty,f as ItemSelected,p as NeedsYou,_ as __namedExportsOrder,l as default};