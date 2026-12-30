import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const modules=new Map();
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
  source=source.replace(/\bexport\s+(const|let|function|class)\s+([A-Za-z_$][\w$]*)/g,(_,kind,id)=>{
    exports.push(id);return kind+' '+id;
  });
  if(/\b(?:import|export)\s/.test(source))throw new Error('Unsupported module syntax in '+name);
  modules.set(name,source+'\nreturn {'+exports.join(',')+'};');
  for(const dep of deps)await load(dep);
}
await load('game.js');
const registry=[...modules].map(([name,body])=>JSON.stringify(name)+':function(requireModule){\n'+body+'\n}').join(',\n');
const bundle='(function(){\n"use strict";\nconst factories={'+registry+'};\nconst cache={};\nfunction requireModule(name){if(cache[name])return cache[name];if(!factories[name])throw Error("Missing module "+name);return cache[name]=factories[name](requireModule)}\nrequireModule("game.js");\n})();';
let html=await readFile(path.join(root,'index.html'),'utf8');
const css=await readFile(path.join(root,'style.css'),'utf8');
html=html.replace(/<link rel="stylesheet" href="\.\/style\.css">/,()=>'<style>\n'+css+'\n</style>');
html=html.replace(/<script type="module" src="\.\/game\.js"><\/script>/,()=>'<script>\n'+bundle.replace(/<\/script/gi,'<\\/script')+'\n</script>');
await writeFile(path.join(root,'BiscuitBrawl.html'),html);
console.log('Built BiscuitBrawl.html ('+Buffer.byteLength(html)+' bytes, '+modules.size+' modules)');

