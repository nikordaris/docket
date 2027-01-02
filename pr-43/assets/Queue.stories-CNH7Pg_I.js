import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{_ as t,b as n,v as r}from"./iframe-DiFUlKnu.js";import{t as i}from"./jsx-runtime-DclU3Yl9.js";import{n as a,r as o}from"./Queue-bU5jGOhm.js";var s,c,l,u,d,f,p,m;function h(){return(h=e((()=>{o(),r(),s=i(),{fn:c}=__STORYBOOK_MODULE_TEST__,l={title:`Components/Queue`,component:a,decorators:[e=>(0,s.jsx)(`div`,{style:{width:320,height:`100vh`,display:`flex`,flexDirection:`column`},children:e()})],args:{onDocket:c(),onSelect:c(),home:!0,selected:null},parameters:{docs:{description:{component:`The docket panel's queue: every docket as a foldable group of its items.`}}}},u=t(),d={args:{items:u.items,dockets:u.dockets,docket:`web-app`}},f={args:{items:u.items,dockets:u.dockets,docket:`web-app`,home:!1,selected:n(u,`Checkout`)}},p={args:{items:[],dockets:[],docket:``}},m=[`Docket`,`ItemSelected`,`Empty`],d.parameters={...d.parameters,docs:{...d.parameters?.docs,source:{originalSource:`{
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
    items: [],
    dockets: [],
    docket: ALL_DOCKETS
  }
}`,...p.parameters?.docs?.source}}}})))()}h();export{d as Docket,p as Empty,f as ItemSelected,m as __namedExportsOrder,l as default};