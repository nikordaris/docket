import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{_ as t,v as n}from"./iframe-BLfmX8bE.js";import{t as r}from"./jsx-runtime-DclU3Yl9.js";import{c as i,d as a,f as o,l as s,m as c,n as l,p as u,r as d,u as f}from"./Settings-S-qee7GW.js";var p,m,h,g,_,v,y,b,x,S,C,w,T,E,D,O,k;function A(){return(A=e((()=>{c(),o(),f(),d(),n(),p=r(),{fn:m}=__STORYBOOK_MODULE_TEST__,h={title:`Components/Pages`,decorators:[e=>(0,p.jsx)(`div`,{style:{height:`100vh`,overflow:`auto`},children:e()})],parameters:{docs:{description:{component:`The main area's pages, each on its own. They load from the fake backend.`}}}},g=t().items,_={render:()=>(0,p.jsx)(i,{name:`web-app`,items:g,onOpen:m(),onGone:m()})},v={render:()=>(0,p.jsx)(i,{name:`api`,items:g,onOpen:m(),onGone:m()})},y={render:()=>(0,p.jsx)(s,{onCreated:m(),onCancel:m()})},b={render:()=>(0,p.jsx)(u,{docket:`web-app`,name:`web-app`,onOpen:m(),onDocket:m(),onGone:m()})},x={render:()=>(0,p.jsx)(u,{docket:`api`,name:`api`,onOpen:m(),onDocket:m(),onGone:m()})},S={render:()=>(0,p.jsx)(u,{docket:`web-app`,name:null,onOpen:m(),onDocket:m(),onGone:m()})},C={render:()=>(0,p.jsx)(a,{docket:`web-app`,name:`web-app`,onDocket:m(),onGone:m()})},w={render:()=>(0,p.jsx)(a,{docket:`web-app`,name:`design-system`,onDocket:m(),onGone:m()})},T={render:()=>(0,p.jsx)(a,{docket:`api`,name:`api`,onDocket:m(),onGone:m()})},E={render:()=>(0,p.jsx)(l,{})},D={render:()=>(0,p.jsx)(l,{}),parameters:{demo:{state:e=>{let t=t=>e.tools.find(e=>e.name===t);Object.assign(t(`herdr`),{path:null,version:null,problem:`Not found on PATH`}),Object.assign(t(`gh`),{problem:"Not logged in to GitHub: run `gh auth login` in a terminal"}),Object.assign(t(`git`),{configured:`/opt/homebrew/bin/git`,path:`/opt/homebrew/Cellar/git/2.52.0/bin/git`,version:`git version 2.52.0`}),e.toolSettings={tools:{git:`/opt/homebrew/bin/git`},extraPath:[`~/.local/bin`]}}}}},O={render:()=>(0,p.jsx)(l,{}),parameters:{demo:{state:e=>void(e.toolsPending=[`gh`])}}},k=[`Docket`,`DocketSettingUp`,`NewDocket`,`Source`,`SourceSyncError`,`NewSource`,`Workspace`,`WorkspaceFailed`,`WorkspaceCreating`,`Settings`,`SettingsToolProblems`,`SettingsToolsChecking`],_.parameters={..._.parameters,docs:{..._.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} />
}`,..._.parameters?.docs?.source}}},v.parameters={...v.parameters,docs:{...v.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="api" items={items} onOpen={fn()} onGone={fn()} />
}`,...v.parameters?.docs?.source}}},y.parameters={...y.parameters,docs:{...y.parameters?.docs,source:{originalSource:`{
  render: () => <NewDocketPage onCreated={fn()} onCancel={fn()} />
}`,...y.parameters?.docs?.source}}},b.parameters={...b.parameters,docs:{...b.parameters?.docs,source:{originalSource:`{
  render: () => <SourcePage docket="web-app" name="web-app" onOpen={fn()} onDocket={fn()} onGone={fn()} />
}`,...b.parameters?.docs?.source}}},x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  render: () => <SourcePage docket="api" name="api" onOpen={fn()} onDocket={fn()} onGone={fn()} />
}`,...x.parameters?.docs?.source}}},S.parameters={...S.parameters,docs:{...S.parameters?.docs,source:{originalSource:`{
  render: () => <SourcePage docket="web-app" name={null} onOpen={fn()} onDocket={fn()} onGone={fn()} />
}`,...S.parameters?.docs?.source}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage docket="web-app" name="web-app" onDocket={fn()} onGone={fn()} />
}`,...C.parameters?.docs?.source}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage docket="web-app" name="design-system" onDocket={fn()} onGone={fn()} />
}`,...w.parameters?.docs?.source}}},T.parameters={...T.parameters,docs:{...T.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage docket="api" name="api" onDocket={fn()} onGone={fn()} />
}`,...T.parameters?.docs?.source}}},E.parameters={...E.parameters,docs:{...E.parameters?.docs,source:{originalSource:`{
  render: () => <SettingsPage />
}`,...E.parameters?.docs?.source}}},D.parameters={...D.parameters,docs:{...D.parameters?.docs,source:{originalSource:`{
  render: () => <SettingsPage />,
  parameters: {
    demo: {
      state: (s: State) => {
        const t = (n: string) => s.tools.find(x => x.name === n)!;
        Object.assign(t("herdr"), {
          path: null,
          version: null,
          problem: "Not found on PATH"
        });
        Object.assign(t("gh"), {
          problem: "Not logged in to GitHub: run \`gh auth login\` in a terminal"
        });
        Object.assign(t("git"), {
          configured: "/opt/homebrew/bin/git",
          path: "/opt/homebrew/Cellar/git/2.52.0/bin/git",
          version: "git version 2.52.0"
        });
        s.toolSettings = {
          tools: {
            git: "/opt/homebrew/bin/git"
          },
          extraPath: ["~/.local/bin"]
        };
      }
    }
  }
}`,...D.parameters?.docs?.source},description:{story:`Settings → Tools on a Mac that isn't set up: Herdr missing, gh not logged in, git and an extra
PATH folder set by hand.`,...D.parameters?.docs?.description}}},O.parameters={...O.parameters,docs:{...O.parameters?.docs,source:{originalSource:`{
  render: () => <SettingsPage />,
  parameters: {
    demo: {
      state: (s: State) => void (s.toolsPending = ["gh"])
    }
  }
}`,...O.parameters?.docs?.source},description:{story:`Settings → Tools mid-check: every row is listed, and gh's GitHub login check (a network call) is
still running.`,...O.parameters?.docs?.description}}}})))()}A();export{_ as Docket,v as DocketSettingUp,y as NewDocket,S as NewSource,E as Settings,D as SettingsToolProblems,O as SettingsToolsChecking,b as Source,x as SourceSyncError,C as Workspace,T as WorkspaceCreating,w as WorkspaceFailed,k as __namedExportsOrder,h as default};