export {resolve} from '../../tests/three-alias.mjs';

// The same finite lists used by Vite drive unbundled native scenes.
// Do not expand arbitrary paths or allow downloaded modules.
export async function load(url,context,next) {
  if(url.endsWith('.css'))return {format:'module',source:'',shortCircuit:true};
  const result=await next(url,context);
  if(!url.includes('/js/')||!url.endsWith('.js')||result.format!=='module')return result;
  let source=Buffer.from(result.source).toString('utf8');
  if(!source.includes('import.meta.glob'))return result;
  const imports=[];
  source=source.replace(/import\.meta\.glob\((\[[^\]]+\]|'[^']+')(,\s*\{\s*eager:\s*true\s*\})?\)/g,(_,list,eager)=>{
    const files=[...list.matchAll(/'(\.\/[a-z0-9_/-]+\.js)'/gi)];
    return '({'+files.map(([,file])=>{
      const path=JSON.stringify(file);
      if(!eager)return path+':()=>import('+path+')';
      const name='__nativeImport'+imports.length;
      imports.push('import * as '+name+' from '+path+';');
      return path+':'+name;
    }).join(',')+'})';
  }).replaceAll('import.meta.env?.MODE',"'native'");
  return {...result,source:imports.join('\n')+'\n'+source};
}
