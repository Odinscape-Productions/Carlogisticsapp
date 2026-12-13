import { readFileSync, writeFileSync } from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const domain=read('../server/domain.js').replace(/^import .*\n/gm,'').replace(/^export /gm,'');
const reportModules=['pay','activity','staff-report','walkthrough','routes','operations'].map(name=>read('../server/'+name+'.js').replace(/^import .*\n/gm,'').replace(/^export /gm,'')).join('\n');
const map=read('../public/fleet-map.js').replace(/^export /gm,'');
const app=read('../public/desk.js').replace(/^export /gm,'')+'\n'+read('../public/app.js').replace(/^import .*\n/gm,'').replace("if(data)fetch('/api/action'", "if(data&&!globalThis.relayPreview)fetch('/api/action'");
const css=(read('../public/app.css')+'\n'+read('../public/designs.css')+'\n'+read('../public/desk.css')).replaceAll('/relay-road.webp','data:image/webp;base64,'+read('../public/relay-road.webp.base64').trim())
  .replaceAll('/manrope.woff2','data:font/woff2;base64,'+readFileSync(new URL('../public/manrope.woff2',import.meta.url)).toString('base64'))+'\n/* '+read('../public/Manrope-OFL.txt')+' */';
const shell=name=>read('../public/'+name)
  .replace('<link rel="stylesheet" href="/app.css">',()=>'<style>\n'+css+'\n</style>')
  .replace('  <link rel="stylesheet" href="/designs.css">\n','')
  .replace('  <link rel="stylesheet" href="/desk.css">\n','');
const adapter='{\n'+domain+'\n'+reportModules+'\n'+read('sample-routes.js')+'\n'+read('adapter.js')+'\n}\n';
const preview=shell('index.html')
  .replace('<title>Relay Dispatch</title>','<title>Relay Dispatch Interactive Preview</title>')
  .replaceAll('/relay-192.png','public/relay-192.png')
  .replace('/manifest.webmanifest','preview.webmanifest')
  .replace('<script type="module" src="/app.js"></script>',()=>
    '<script type="module">\n'+adapter+map+'\n'+app+'\n</script>');
writeFileSync(new URL('../index.html',import.meta.url),preview);
