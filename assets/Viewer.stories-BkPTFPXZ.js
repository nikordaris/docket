import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{V as t,W as n,z as r}from"./iframe-B0Nes0uF.js";import{c as i,r as a,s as o,t as s}from"./Viewer-CtmDUHex.js";import{t as c}from"./jsx-runtime-DclU3Yl9.js";import{n as l,t as u}from"./PluginReview-DpXeNbRd.js";var d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E;function D(){return(D=e((()=>{a(),i(),l(),t(),d=c(),{fn:f}=__STORYBOOK_MODULE_TEST__,p={title:`Components/Viewer`,decorators:[e=>(0,d.jsx)(`div`,{style:{height:`100vh`,display:`flex`,flexDirection:`column`},children:e()})],parameters:{docs:{description:{component:`What the viewer shows: an item's rendered document, a file in the editor, a plugin to review.`}}}},m=r(),h=m.docs[n(m,`Checkout`)][0],g={render:()=>(0,d.jsx)(s,{doc:h,onSelect:f()})},_=`export function restoreCart(id: string) {
  // Keep the cart across expired sessions.
  return JSON.parse(localStorage.getItem(\`cart:\${id}\`) ?? "[]");
}
`,v={path:`/w/src/cart.ts`,label:`web-app/src/cart.ts`,content:_,saved:_,readOnly:!1,diskChanged:null,problem:null},y={onEdit:f(),onSave:f(),onReload:f(),onKeep:f(),onSelect:f()},b={render:()=>(0,d.jsx)(o,{tab:v,...y})},x={render:()=>(0,d.jsx)(o,{tab:{...v,content:_+`
export const VERSION = 2;
`},...y})},S={render:()=>(0,d.jsx)(o,{tab:{...v,content:_+`// mine
`,diskChanged:_+`// theirs
`},...y})},C={render:()=>(0,d.jsx)(o,{tab:{...v,path:`/w/logo.png`,label:`logo.png`,problem:`binary`},...y})},w={render:()=>(0,d.jsx)(o,{tab:{...v,readOnly:!0},...y})},T={render:()=>(0,d.jsx)(`div`,{className:`page`,children:(0,d.jsx)(u,{title:`Review Linear`,intro:(0,d.jsx)(`p`,{children:`Docket runs this plugin's code on your machine. Read it before you enable it.`}),files:m.pluginFiles.linear,openFile:`plugin.json`,onEnable:f(),onCancel:f()})})},E=[`Document`,`File`,`FileUnsaved`,`FileChangedOnDisk`,`FileBinary`,`FileReadOnly`,`PluginToReview`],g.parameters={...g.parameters,docs:{...g.parameters?.docs,source:{originalSource:`{
  render: () => <DocView doc={doc} onSelect={fn()} />
}`,...g.parameters?.docs?.source}}},b.parameters={...b.parameters,docs:{...b.parameters?.docs,source:{originalSource:`{
  render: () => <FileEditor tab={tab} {...editor} />
}`,...b.parameters?.docs?.source}}},x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  render: () => <FileEditor tab={{
    ...tab,
    content: code + "\\nexport const VERSION = 2;\\n"
  }} {...editor} />
}`,...x.parameters?.docs?.source}}},S.parameters={...S.parameters,docs:{...S.parameters?.docs,source:{originalSource:`{
  render: () => <FileEditor tab={{
    ...tab,
    content: code + "// mine\\n",
    diskChanged: code + "// theirs\\n"
  }} {...editor} />
}`,...S.parameters?.docs?.source}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
  render: () => <FileEditor tab={{
    ...tab,
    path: "/w/logo.png",
    label: "logo.png",
    problem: "binary"
  }} {...editor} />
}`,...C.parameters?.docs?.source}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
  render: () => <FileEditor tab={{
    ...tab,
    readOnly: true
  }} {...editor} />
}`,...w.parameters?.docs?.source}}},T.parameters={...T.parameters,docs:{...T.parameters?.docs,source:{originalSource:`{
  render: () => <div className="page">
      <PluginReview title="Review Linear" intro={<p>Docket runs this plugin's code on your machine. Read it before you enable it.</p>} files={s.pluginFiles.linear} openFile="plugin.json" onEnable={fn()} onCancel={fn()} />
    </div>
}`,...T.parameters?.docs?.source}}}})))()}D();export{g as Document,b as File,C as FileBinary,S as FileChangedOnDisk,w as FileReadOnly,x as FileUnsaved,T as PluginToReview,E as __namedExportsOrder,p as default};