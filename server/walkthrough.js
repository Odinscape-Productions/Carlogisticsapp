const walkthroughSites={
  doncaster:{town:'Doncaster',address:'Doncaster station\nStation Court\nDoncaster\nDN1 1PE'},
  leeds:{town:'Leeds',address:'BCA Leeds\nPontefract Lane, Cross Green Business Park\nLeeds\nLS9 0PS'},
  sheffield:{town:'Sheffield',address:'Sheffield station\nSheaf Street\nSheffield\nS1 2BP'},
  york:{town:'York',address:'York station\nStation Road\nYork\nYO24 1AB'},
  hull:{town:'Hull',address:'Hull Paragon station\nFerensway\nHull\nHU1 3QX'},
  wakefield:{town:'Wakefield',address:'Wakefield Westgate station\nMulberry Way\nWakefield\nWF1 2QN'},
  rothwell:{town:'Rothwell',address:'Manheim Leeds\nLeeds Road\nRothwell\nLS26 0JE'}
};

export function walkthroughJobs(now){
  const move=(from,to,job)=>({photos:[],from:walkthroughSites[from].town,to:walkthroughSites[to].town,
    collectionAddress:walkthroughSites[from].address,deliveryAddress:walkthroughSites[to].address,...job});
  return [
    move('doncaster','leeds',{id:'RL-1042',car:'Škoda Octavia Estate',plate:'TRN-742',driver:'jamie',pick:'09:00',due:'11:00',step:3,location:'Pontefract',locationAt:now-240000,client:'Calder Fleet Remarketing',collectionContact:'Fleet release desk',deliveryContact:'Vehicle intake',notes:'Dealer stock transfer. Confirm the release reference and collect both keys.'}),
    move('sheffield','york',{id:'RL-1043',car:'Volkswagen ID.3',plate:'TRN-683',driver:'taylor',pick:'10:15',due:'13:15',step:1,location:'Sheffield',locationAt:now-420000,client:'Ouse Valley EV Leasing',collectionContact:'Lease handback team',deliveryContact:'Receiving agent',issue:'The collection contact has asked dispatch to confirm which meeting point to use.',notes:'Lease return. Check for both charging cables at collection.'}),
    move('hull','doncaster',{id:'RL-1045',car:'Vauxhall Corsa',plate:'TRN-516',driver:'jamie',pick:'15:30',due:'18:00',step:0,location:'',client:'Estuary Motor Sales',collectionContact:'Vehicle preparation',deliveryContact:'Sales handover',notes:'Retail relocation. Confirm the key count and record any existing marks.'}),
    move('wakefield','rothwell',{id:'RL-1044',car:'Kia Sportage',plate:'TRN-294',driver:'taylor',pick:'08:45',due:'10:30',step:4,location:'Rothwell',locationAt:now-86400000,completion:{driver:'taylor',at:now-86400000},client:'Calder Fleet Remarketing',notes:'End-of-lease handback.',
      handovers:{
        Collection:[{signedBy:'Casey Wood',by:'Walkthrough driver',at:now-88800000,condition:'Existing damage noted',note:'Small scuff on the rear bumper. Two keys received.',odometer:38214}],
        Delivery:[{signedBy:'Robin Taylor',by:'Walkthrough driver',at:now-86400000,condition:'Existing damage noted',note:'Rear bumper scuff matches the collection notes. Both keys handed over.',odometer:38225}]
      }})
  ];
}
