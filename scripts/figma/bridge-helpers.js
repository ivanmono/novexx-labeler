/* global figma */
/**
 * Helpers that live in the Figma file as plugin data on the root (P4-16). Run this file's body once through
 * `figma_execute` after a change. Also stored there: `hmi.builder` (build-frames.js), `hmi.unpack`
 * (unpack-frames.js), `hmi.dict` (pack-dict.json), `hmi.sets` (_sets.json of pack.mjs), `hmi.logo` (image fill).
 *
 * Call one with: new (Object.getPrototypeOf(async function () {}).constructor)('LIST', 'HASH', 'PAGE', body)(…)
 */
// (LIST, HASH, PAGE): check the payload, build the frames in place, keep the source on each frame
figma.root.setPluginData(
  'hmi.run',
  "const g=(k)=>figma.root.getPluginData(k);\nconst s=JSON.stringify(LIST);let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;\nif(h!==HASH)throw new Error('payload differs from the capture: '+h+' / '+s.length);\nconst caps=new Function(g('hmi.unpack')+'return unpackFrames')()(LIST,JSON.parse(g('hmi.dict')),JSON.parse(g('hmi.sets')));\nconst build=new Function(g('hmi.builder')+'\\nreturn buildFrames;')();\nconst t=Date.now();const r=await build(caps,PAGE);const pg=figma.currentPage;for(const x of r){const f=pg.children.find(q=>q.id===x.id);if(f)for(const q of f.findAll(z=>z.name==='logo__img'))q.fills=JSON.parse(g('hmi.logo'))}\nfor(let i=0;i<r.length;i++){const f=figma.currentPage.children.find(q=>q.id===r[i].id);if(f)f.setPluginData('hmi.src',JSON.stringify(LIST[i]))}\nreturn {ms:Date.now()-t,r:r.map(x=>[x.name.replace(' / dark / portrait',''),x.id||x.skipped])};",
);
// (PAGE, FROM, TO): build frames again from the source kept on them, after a builder or component change
figma.root.setPluginData(
  'hmi.rebuild',
  "const pg=figma.root.children.find(q=>q.name===PAGE);await pg.loadAsync();const F=pg.children.filter(f=>f.getPluginData('hmi.src')).slice(FROM,TO);const LIST=F.map(f=>JSON.parse(f.getPluginData('hmi.src')));const s=JSON.stringify(LIST);let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;const A=Object.getPrototypeOf(async function(){}).constructor;return await new A('LIST','HASH','PAGE',figma.root.getPluginData('hmi.run'))(LIST,h,PAGE);",
);
// (NAMES like 'errors|list-L1', PAGE): a sheet "~review" of up to ten copies at y 20000, for one screenshot
figma.root.setPluginData(
  'hmi.sheet',
  "const pg=figma.root.children.find(q=>q.name===PAGE);await pg.loadAsync();\nfor(const q of pg.children.filter(q=>q.name.startsWith('~review')))q.remove();\nconst f=figma.createFrame();pg.appendChild(f);f.name='~review';f.x=0;f.y=20000;f.fills=[{type:'SOLID',color:{r:1,g:1,b:1}}];const n=NAMES.length,c=Math.min(5,n);f.resize(c*500-20,Math.ceil(n/c)*820-20);\nNAMES.forEach((s,i)=>{const o=pg.children.find(q=>q.name===s.replace('|',' / dark / portrait / '));if(!o)throw new Error('missing '+s);const d=o.clone();f.appendChild(d);d.x=(i%c)*500;d.y=Math.floor(i/c)*820;});return f.id;",
);
