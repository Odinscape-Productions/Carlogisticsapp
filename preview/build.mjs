import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const domain=read('../server/domain.js').replace(/^import .*\n/,'').replace(/^export /gm,'');
const reportModules=['pay','activity','staff-report','walkthrough','booking'].map(name=>read('../server/'+name+'.js').replace(/^import .*\n/gm,'').replace(/^export /gm,'')).join('\n');
const map=read('../public/fleet-map.js').replace(/^export /gm,'');
const app=read('../public/app.js').replace(/^import .*\n/,'').replace("if(data)fetch('/api/action'", "if(data&&!globalThis.relayPreview)fetch('/api/action'");
const css=(read('../public/app.css')+'\n'+read('../public/designs.css')).replaceAll('/relay-road.webp','data:image/webp;base64,'+read('../public/relay-road.webp.base64').trim());
const shell=name=>read('../public/'+name)
  .replace('<link rel="stylesheet" href="/app.css">',()=>'<style>\n'+css+'\n</style>')
  .replace('  <link rel="stylesheet" href="/designs.css">\n','');
const adapter='{\n'+domain+'\n'+reportModules+'\n'+read('adapter.js')+'\n}\n';
const preview=shell('index.html')
  .replace('<title>Relay Dispatch</title>','<title>Relay Dispatch Interactive Preview</title>')
  .replaceAll('/relay-192.png','public/relay-192.png')
  .replace('/manifest.webmanifest','preview.webmanifest')
  .replace('<script type="module" src="/app.js"></script>',()=>
    '<script type="module">\n'+adapter+map+'\n'+app+'\n</script>');
const booking=shell('book.html')
  .replaceAll('/relay-192.png','../public/relay-192.png')
  .replace('href="/"','href="../"')
  .replace('<script type="module" src="/booking.js"></script>',()=>'<script type="module">\n'+adapter+read('../public/booking.js')+'\n</script>');
writeFileSync(new URL('../index.html',import.meta.url),preview);
mkdirSync(new URL('../book/',import.meta.url),{recursive:true});
writeFileSync(new URL('../book/index.html',import.meta.url),booking);

