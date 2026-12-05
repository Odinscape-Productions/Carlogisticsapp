import { readFileSync, writeFileSync } from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const domain=read('../server/domain.js').replace(/^import .*\n/,'').replace(/^export /gm,'');
const reportModules=['pay','activity','staff-report'].map(name=>read('../server/'+name+'.js').replace(/^import .*\n/gm,'').replace(/^export /gm,'')).join('\n');
const map=read('../public/fleet-map.js').replace(/^export /gm,'');
const app=read('../public/app.js').replace(/^import .*\n/,'').replace("if(data)fetch('/api/action'", "if(data&&!globalThis.relayPreview)fetch('/api/action'");
const css=read('../public/app.css')+'\n'+read('../public/designs.css');
const shell=read('../public/index.html')
  .replace('<title>Relay Dispatch</title>','<title>Relay Dispatch Interactive Preview</title>')
  .replaceAll('/relay-192.png','public/relay-192.png')
  .replace('/manifest.webmanifest','preview.webmanifest')
  .replace('<link rel="stylesheet" href="/app.css">',()=>'<style>\n'+css+'\n</style>')
  .replace('  <link rel="stylesheet" href="/designs.css">\n','')
  .replace('<script type="module" src="/app.js"></script>',()=>
    '<script type="module">\n{\n'+domain+'\n'+reportModules+'\n'+read('adapter.js')+'\n}\n'+map+'\n'+app+'\n</script>');
writeFileSync(new URL('../index.html',import.meta.url),shell);

