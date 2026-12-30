import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const modules=new Map();
// The names a const/let statement starting at `from` declares: split its declarator list on
// top-level commas (outside brackets and strings) and take the name before each '='.
export function declaredNames(src,from){
  const names=[];let depth=0,quote=null,start=from;
  const take=end=>{const m=/^\s*([A-Za-z_$][\w$]*)/.exec(src.slice(start,end));if(m)names.push(m[1])};
  for(let i=from;i<src.length;i++){
    const c=src[i];
    if(quote){if(c==='\\')i++;else if(c===quote)quote=null;continue}
    if(c==='"'||c==="'"||c==='`'){quote=c;continue}
    if('([{'.includes(c))depth++;
    else if(')]}'.includes(c))depth--;
    else if(depth===0&&c===','){take(i);start=i+1}
    else if(depth===0&&(c===';'||c==='\n')){take(i);return names}
  }
  take(src.length);return names;
}
async function load(name){
  if(modules.has(name))return;
  modules.set(name,'');
  let source=await readFile(path.join(root,name),'utf8');
  const deps=[];
  source=source.replace(/^import\s*\{([^}]+)\}\s*from\s*['"]\.\/([^'"]+)['"];?\s*$/gm,(_,symbols,file)=>{
    deps.push(file);
    return 'const {'+symbols+'} = requireModule('+JSON.stringify(file)+');';
  });
  const exports=[];
  source=source.replace(/\bexport\s+(function|class)\s+([A-Za-z_$][\w$]*)/g,(_,kind,id)=>{
    exports.push(id);return kind+' '+id;
  });
  // export const A=1,B=2; exports every name in the list, not only the first.
  source=source.replace(/\bexport\s+(const|let)\s+/g,(m,kind,at,src)=>{
    exports.push(...declaredNames(src,at+m.length));return kind+' ';
  });
  if(/\b(?:import|export)\s/.test(source))throw new Error('Unsupported module syntax in '+name);
  modules.set(name,source+'\nreturn {'+exports.join(',')+'};');
  for(const dep of deps)await load(dep);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
await load('game.js');
const registry=[...modules].map(([name,body])=>JSON.stringify(name)+':function(requireModule){\n'+body+'\n}').join(',\n');
const bundle='(function(){\n"use strict";\nconst factories={'+registry+'};\nconst cache={};\nfunction requireModule(name){if(cache[name])return cache[name];if(!factories[name])throw Error("Missing module "+name);return cache[name]=factories[name](requireModule)}\nrequireModule("game.js");\n})();';
let html=await readFile(path.join(root,'index.html'),'utf8');
const css=await readFile(path.join(root,'style.css'),'utf8');
html=html.replace(/<link rel="stylesheet" href="\.\/style\.css">/,()=>'<style>\n'+css+'\n</style>');
html=html.replace(/<script type="module" src="\.\/game\.js"><\/script>/,()=>'<script>\n'+bundle.replace(/<\/script/gi,'<\\/script')+'\n</script>');
await writeFile(path.join(root,'BiscuitBrawl.html'),html);
console.log('Built BiscuitBrawl.html ('+Buffer.byteLength(html)+' bytes, '+modules.size+' modules)');
}
