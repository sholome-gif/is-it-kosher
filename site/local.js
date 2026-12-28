/* Local kosher (v152 candidate, Sholom Dec 21, 2026 1:04 PM PT).
   Two paths: "Use my location" (geolocation only on tap; coordinates
   stay on this device — nearest place is found from bundled city
   centroids, no reverse-geocode call, nothing sent to our server or
   training) and destination search (e.g. Cabo, Jerusalem, London).
   Page: Nearby establishments (2,145 dataset, distance-sorted when
   location known) · Local certifying agencies (agency database +
   certifiers of local places, approval tags, seal image if any) ·
   Local product lists & resources (country-matched from the app's
   Resources links) · Local notes (sourced, dated; never invented).
   Not found here does NOT mean not kosher / none exist.
   v152: radius selector (1/5/10/25/50 mi, 10 default) + traffic-light
   certification status. GREEN = current certificate verified (future
   expiry, or agency current listing checked Dec 21, 2026) under a named
   certifier. YELLOW = listed but not verified current — call to ask.
   RED = only with source evidence: kosher-style not certified (does not
   claim kosher), decertified/gave up hechsher, certificate expired with
   no renewal source, or reported closed. Absence from our data is NEVER
   red. Distances approximate (city centroid) unless exact coords given. */
(function (root) {
  'use strict';
  var CHECKED = 'Dec 21, 2026';

  /* City centroids [lat, lon] — approximate, for distance sorting only. */
  var CITIES = {
    'brooklyn|usa':[40.68,-73.94],'new york|usa':[40.71,-74.01],'teaneck|usa':[40.90,-74.01],
    'cedarhurst|usa':[40.62,-73.73],'lawrence|usa':[40.61,-73.73],'woodmere|usa':[40.63,-73.71],
    'flushing|usa':[40.77,-73.83],'forest hills|usa':[40.72,-73.84],'far rockaway|usa':[40.60,-73.76],
    'great neck|usa':[40.80,-73.73],'hewlett|usa':[40.64,-73.69],'englewood|usa':[40.89,-73.98],
    'fair lawn|usa':[40.94,-74.13],'bergen county|usa':[40.96,-74.07],'fresh meadows|usa':[40.74,-73.79],
    'atlanta|usa':[33.75,-84.39],'baltimore|usa':[39.29,-76.61],'boca raton|usa':[26.37,-80.13],
    'hollywood|usa':[26.01,-80.15],'miami|usa':[25.76,-80.19],'miami beach|usa':[25.79,-80.13],
    'surfside|usa':[25.88,-80.13],'aventura|usa':[25.96,-80.14],'fort lauderdale|usa':[26.12,-80.14],
    'hallandale beach|usa':[25.98,-80.15],'dania beach|usa':[26.05,-80.14],'davie|usa':[26.08,-80.23],
    'boynton beach|usa':[26.53,-80.09],'north miami beach|usa':[25.93,-80.16],
    'houston|usa':[29.76,-95.37],'bellaire|usa':[29.71,-95.46],'dallas|usa':[32.78,-96.80],
    'plano|usa':[33.02,-96.70],'austin|usa':[30.27,-97.74],'san antonio|usa':[29.42,-98.49],
    'denver|usa':[39.74,-104.99],'los angeles|usa':[34.05,-118.24],'las vegas|usa':[36.17,-115.14],
    'phoenix|usa':[33.45,-112.07],'scottsdale|usa':[33.49,-111.93],'chicago|usa':[41.88,-87.63],
    'skokie|usa':[42.03,-87.73],'seattle|usa':[47.61,-122.33],'portland|usa':[45.52,-122.68],
    'palo alto|usa':[37.44,-122.16],'oakland|usa':[37.80,-122.27],'philadelphia|usa':[39.95,-75.17],
    'boston|usa':[42.36,-71.06],'brookline|usa':[42.33,-71.12],'cambridge|usa':[42.37,-71.11],
    'washington|usa':[38.91,-77.04],'rockville|usa':[39.08,-77.15],'silver spring|usa':[39.00,-77.03],
    'st. louis|usa':[38.63,-90.20],'southfield|usa':[42.47,-83.22],'memphis|usa':[35.15,-90.05],
    'nashville|usa':[36.16,-86.78],'charleston|usa':[32.78,-79.93],'charlotte|usa':[35.23,-80.84],
    'norfolk|usa':[36.85,-76.29],'overland park|usa':[38.98,-94.67],
    'toronto|canada':[43.65,-79.38],'thornhill|canada':[43.81,-79.42],'vaughan|canada':[43.84,-79.51],
    'montreal|canada':[45.50,-73.57],'côte saint-luc|canada':[45.47,-73.67],'ottawa|canada':[45.42,-75.70],
    'vancouver|canada':[49.28,-123.12],
    'jerusalem|israel':[31.77,35.21],'tel aviv-yafo|israel':[32.09,34.78],'haifa|israel':[32.79,34.99],
    'tiberias|israel':[32.79,35.53],'ashdod|israel':[31.80,34.66],'beersheba|israel':[31.25,34.79],
    'netanya|israel':[32.32,34.86],'eilat|israel':[29.56,34.95],'tzfat|israel':[32.96,35.50],
    "beit shemesh|israel":[31.75,34.99],"modi'in-maccabim-re'ut|israel":[31.90,35.01],
    'london|united kingdom':[51.51,-0.13],'manchester|united kingdom':[53.48,-2.24],
    'borehamwood|united kingdom':[51.66,-0.27],
    'paris|france':[48.86,2.35],'vienna|austria':[48.21,16.37],'rome|italy':[41.90,12.50],
    'milan|italy':[45.46,9.19],'antwerp|belgium':[51.22,4.40],'madrid|spain':[40.42,-3.70],
    'barcelona|spain':[41.39,2.17],'berlin|germany':[52.52,13.40],'amsterdam|netherlands':[52.37,4.90],
    'zurich|switzerland':[47.38,8.54],'geneva|switzerland':[46.20,6.14],'prague|czech republic':[50.08,14.44],
    'budapest|hungary':[47.50,19.04],'istanbul|turkey':[41.01,28.98],'tbilisi|georgia':[41.72,44.78],
    'moscow|russia':[55.76,37.62],'stockholm|sweden':[59.33,18.07],'gibraltar|gibraltar':[36.14,-5.35],
    'casablanca|morocco':[33.57,-7.59],'marrakech|morocco':[31.63,-7.99],
    'johannesburg|south africa':[-26.20,28.05],'cape town|south africa':[-33.92,18.42],
    'sydney|australia':[-33.87,151.21],'melbourne|australia':[-37.81,144.96],'perth|australia':[-31.95,115.86],
    'panama city|panama':[8.98,-79.52],'mexico city|mexico':[19.43,-99.13],
    'cabo san lucas|mexico':[22.89,-109.92],'san jose del cabo / los cabos|mexico':[23.06,-109.70],
    'los cabos|mexico':[23.00,-109.85],'buenos aires|argentina':[-34.60,-58.38],
    'sao paulo|brazil':[-23.55,-46.63],'rio de janeiro|brazil':[-22.91,-43.17],
    'santiago|chile':[-33.45,-70.67],'bogota|colombia':[4.71,-74.07],'lima|peru':[-12.05,-77.04],
    'dubai|united arab emirates':[25.20,55.27],'bangkok|thailand':[13.76,100.50],
    'hong kong|hong kong':[22.32,114.17],'singapore|singapore':[1.35,103.82]
  };
  var COUNTRIES = {
    'usa':[39.8,-98.6],'israel':[31.0,34.9],'canada':[56.1,-106.3],'united kingdom':[54.0,-2.5],
    'south africa':[-29.0,25.0],'australia':[-25.3,133.8],'panama':[8.5,-80.8],'france':[46.6,2.5],
    'mexico':[23.6,-102.6],'italy':[42.8,12.8],'austria':[47.6,14.1],'argentina':[-38.4,-63.6],
    'brazil':[-14.2,-51.9],'belgium':[50.6,4.6],'spain':[40.2,-3.6],'switzerland':[46.8,8.2],
    'germany':[51.2,10.4],'united arab emirates':[24.2,54.3],'netherlands':[52.2,5.3],
    'chile':[-33.5,-70.7],'morocco':[31.8,-6.0],'colombia':[4.6,-74.1],'russia':[61.5,105.3],
    'thailand':[15.9,101.0],'czech republic':[49.8,15.5],'hungary':[47.2,19.5],'turkey':[39.0,35.2],
    'georgia':[42.3,43.7],'gibraltar':[36.14,-5.35],'hong kong':[22.32,114.17],'peru':[-9.2,-75.0],
    'singapore':[1.35,103.82],'sweden':[62.0,15.0],'china':[35.0,105.0],'poland':[52.1,19.4],
    'greece':[39.1,22.0],'uruguay':[-32.5,-55.8],'ukraine':[49.0,32.0],'new zealand':[-41.8,172.8],
    'japan':[36.2,138.3],'india':[21.1,78.4],'bahamas':[25.0,-77.4],'denmark':[56.3,9.5],
    'ireland':[53.4,-8.2],'portugal':[39.6,-8.0],'south korea':[36.5,127.9],'indonesia':[-2.2,118.0],
    'dominican republic':[18.7,-70.2],'cayman islands':[19.3,-81.3],'aruba':[12.5,-69.97]
  };
  var ALIASES = {
    'cabo':['Cabo San Lucas','Mexico'],'los cabos':['Los Cabos','Mexico'],
    'cabo san lucas':['Cabo San Lucas','Mexico'],'san jose del cabo':['San Jose del Cabo / Los Cabos','Mexico'],
    'nyc':['New York','USA'],'new york city':['New York','USA'],'la':['Los Angeles','USA'],
    'tel aviv':['Tel Aviv-Yafo','Israel'],'uk':['','United Kingdom'],'england':['','United Kingdom'],
    'america':['','USA'],'united states':['','USA'],'uae':['','United Arab Emirates'],
    'sao paulo':['Sao Paulo','Brazil'],'são paulo':['Sao Paulo','Brazil'],'bogotá':['Bogota','Colombia']
  };
  /* Sourced local notes only — each with source link + date. */
  var NOTES = {
    'mexico':[{ text:'Many Mexican products are covered by agency product lists (KMD, KA) rather than a seal you can rely on alone — KMD\'s list itself notes meat/dairy/pareve, mehadrin, chalav stam, pat Yisrael and where a seal is required. Check the list for the exact product.',
      url:'https://kosher.com.mx/', source:'KMD / Kosher Maguen David (Mexico)', checked:CHECKED }],
    'israel':[{ text:'Certification tiers are not interchangeable: Rabbanut regular vs Mehadrin, Badatz Eida/Machpud/Rubin/Beit Yosef, Tzohar and OU are recorded separately in this app. Check which tier a place/product actually holds.',
      url:'https://www.kosharot.co.il/index2.php?id=412037&lang=HEB', source:'Kosharot — recommended restaurants & halls (Israel)', checked:CHECKED }],
    'united kingdom':[{ text:'KLBD publishes a searchable product list for the UK; a product approved in another country may be a different formulation here — check the UK list.',
      url:'https://kosher.org.uk/kosher-products/kosher-product-search/', source:'KLBD (London Beth Din) product search', checked:CHECKED }],
    'argentina':[{ text:'Ajdut Kosher\'s Lista Kosher covers supermarket products with or without a symbol; Argentine manufacture matters — check the exact product on the list.',
      url:'https://www.kosher.org.ar/listakosher', source:'Argentina — Ajdut Kosher Lista Kosher', checked:CHECKED }],
    'panama':[{ text:'Kosher Panamá lists approved imports with a symbol-required field; many entries are sourced from cRc/STAR-K — check the exact product and whether a symbol is required.',
      url:'https://kosher.com.pa/bebidas/agua/', source:'Panama — Kosher Panamá product lists', checked:CHECKED }]
  };


  /* RED starter set — kosher-style, not certified, does not claim kosher.
     Each with source evidence checked Dec 21, 2026. Never add a place
     here from absence or name alone. coords approximate (address-level). */
  var RED_PLACES = [
    {name:"Katz's Delicatessen",type:'restaurant',address:'205 East Houston Street',city:'New York',region:'NY',country:'USA',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'',coords:[40.722,-73.987],certStatus:'kosher-style',certNote:'Own FAQ: "Are you Kosher? A. No, we are not Kosher."',sourceName:"Katz's Delicatessen FAQ / Wikipedia",sourceUrl:"https://en.wikipedia.org/wiki/Katz's_Delicatessen"},
    {name:"Sarge's Delicatessen & Diner",type:'restaurant',address:'548 Third Avenue',city:'New York',region:'NY',country:'USA',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'',coords:[40.747,-73.976],certStatus:'kosher-style',certNote:'Described as Jewish deli and kosher style restaurant; not certified kosher.',sourceName:"Sarge's Deli — Wikipedia / NYC deli guide",sourceUrl:"https://en.wikipedia.org/wiki/Sarge's_Deli"},
    {name:"Canter's Deli",type:'restaurant',address:'419 North Fairfax Avenue',city:'Los Angeles',region:'CA',country:'USA',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'',coords:[34.082,-118.361],certStatus:'kosher-style',certNote:'Own FAQ: "Are you Kosher? No, we are not Kosher."',sourceName:"Canter's Deli FAQ",sourceUrl:'https://cantersdeli.com/page/faq'},
    {name:"Langer's Delicatessen-Restaurant",type:'restaurant',address:'704 South Alvarado Street',city:'Los Angeles',region:'CA',country:'USA',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'',coords:[34.062,-118.276],certStatus:'kosher-style',certNote:'Kosher-style delicatessen; not kosher (ham on menu, meat with cheese).',sourceName:"Langer's Deli — Wikipedia",sourceUrl:"https://en.wikipedia.org/wiki/Langer%27s_Deli"},
    {name:"Manny's Cafeteria & Delicatessen",type:'restaurant',address:'1141 South Jefferson Street',city:'Chicago',region:'IL',country:'USA',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'',coords:[41.869,-87.647],certStatus:'kosher-style',certNote:'Self-described "Jewish-style cafeteria", although it is not kosher.',sourceName:"Manny's Deli — Wikipedia",sourceUrl:"https://en.wikipedia.org/wiki/Manny%27s_Deli"},
    {name:"Schwartz's Deli (Montreal Hebrew Delicatessen)",type:'restaurant',address:'3895 Saint-Laurent Boulevard',city:'Montreal',region:'QC',country:'Canada',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'(514) 842-4813',coords:[45.516,-73.578],certStatus:'kosher-style',certNote:'Kosher style rather than kosher.',sourceName:"Schwartz's — Wikipedia",sourceUrl:"https://en.wikipedia.org/wiki/Schwartz's"},
    {name:'Beigel Bake (Brick Lane)',type:'bakery',address:'159 Brick Lane',city:'London',region:'',country:'United Kingdom',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'020 7729 0616',coords:[51.524,-0.072],certStatus:'kosher-style',certNote:'Own FAQ: salt beef not kosher; "we\'re not strictly kosher."',sourceName:'Beigel Bake FAQ',sourceUrl:'https://www.beigelbake.co.uk/products/salt-beef-sandwich'},
    {name:"Dingfelder's Delicatessen",type:'restaurant',address:'1318 E Pine St',city:'Seattle',region:'WA',country:'USA',meatDairy:'',certifier:'None',covers:'Kosher-style — not certified (does not claim kosher)',standards:{},phone:'(206) 403-1365',coords:[47.615,-122.314],certStatus:'kosher-style',certNote:'Not kosher certified; kitchen not kosher certified (some ingredients kosher).',sourceName:"Dingfelder's listing / Eater note",sourceUrl:'https://www.postcard.inc/@eater/p/dSZe_tcmexk/dingfelders-delicatessen'}
  ];
  var STD_LABEL = {glatt:'Glatt',chalavYisroel:'Chalav Yisroel',pasYisroel:'Pas Yisroel',
    bishulYisroel:'Bishul Yisroel',yoshon:'Yoshon',mevushalWine:'Mevushal wine',
    mashgiachTemidi:'Mashgiach temidi',pesach:'Kosher for Pesach'};
  function standardsText(it){
    var st=it.standards||{}, out=[];
    Object.keys(STD_LABEL).forEach(function(k){
      var v=st[k]; if(v===true)out.push(STD_LABEL[k]);
      else if(typeof v==='string'&&v)out.push(STD_LABEL[k]+': '+v);
    });
    return out.length?out.join(' · '):'Standards not stated by source';
  }
  /* certExpiry arrives in mixed formats: ISO plus human "December 31,
     2026" / "Dec 31, 2026" / "10/31/2027" (20 of 76 dated rows in
     v231). Normalize to ISO YYYY-MM-DD or return null — never guess:
     month-year ("December 2026") has no day, and an ambiguous slash
     date (03/04/2027) could be either order, so both stay unparsed
     and fall through to the status field rather than flipping a
     place green/red on a guessed date. Slash dates parse only when
     one component > 12 forces the order. */
  var EXP_MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function expIso(y, m, d) {
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 ||
        dt.getUTCDate() !== d) return null;
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }
  function parseCertExpiry(s) {
    s = String(s || '').trim();
    if (!s) return null;
    var m, mo;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)))
      return expIso(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/))) {
      mo = EXP_MONTHS[m[1].slice(0, 3).toLowerCase()];
      return mo ? expIso(+m[3], mo, +m[2]) : null;
    }
    if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/))) {
      mo = EXP_MONTHS[m[2].slice(0, 3).toLowerCase()];
      return mo ? expIso(+m[3], mo, +m[1]) : null;
    }
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
      var a = +m[1], b = +m[2];
      if (a > 12 && b <= 12) return expIso(+m[3], b, a);
      if (b > 12 && a <= 12) return expIso(+m[3], a, b);
      return null;
    }
    return null;
  }
  /* Traffic light. today: 'YYYY-MM-DD' (defaults to real today). */
  function trafficLight(it, today){
    today=today||new Date().toISOString().slice(0,10);
    var note=String(it.certNote||'')+' '+String(it.covers||'');
    /* Data carries status + certStatus; either field's red wins
       (98 unverified listings carry it only in status). */
    var sts=[it.certStatus,it.status];
    var has=function(v){return sts.indexOf(v)!==-1;};
    if(has('kosher-style')||has('not-certified'))
      return{color:'red',icon:'✕',label:'Kosher-style — not certified (does not claim kosher)'};
    if(has('decertified'))
      return{color:'red',icon:'✕',label:'Decertified — no longer certified, do not rely on this listing'};
    if(/gave up|no longer kosher|decertif/i.test(note)&&!has('current')&&!has('certified'))
      return{color:'red',icon:'✕',label:'No longer certified — see source'};
    var expIsoStr=parseCertExpiry(it.certExpiry);
    if(has('expired')||(expIsoStr&&expIsoStr<today))
      return{color:'red',icon:'✕',label:'Certificate expired'+(it.certExpiry?' '+it.certExpiry:'')+' — not verified current'};
    if(has('closed')||/reported (it )?closed/i.test(note))
      return{color:'red',icon:'✕',label:'Reported closed — see source'};
    var named=it.certifier&&norm(it.certifier)!=='unknown'&&norm(it.certifier)!=='none';
    if(has('unverified-guide-listing'))
      return{color:'yellow',icon:'?',label:'Unverified guide listing — certifier not named, ask for the current teuda'};
    if((has('current')||has('certified'))&&named&&!/stale\/conflict|conflict\/stale/i.test(note))
      return{color:'green',icon:'✓',label:'Certified — current'+
        (it.certExpiry?', certificate to '+it.certExpiry:', checked '+CHECKED)};
    return{color:'yellow',icon:'?',label:'Not verified current — call to ask'};
  }

  function norm(s){return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function haversineKm(a,b){var R=6371,dLa=(b[0]-a[0])*Math.PI/180,dLo=(b[1]-a[1])*Math.PI/180;
    var h=Math.sin(dLa/2)*Math.sin(dLa/2)+Math.cos(a[0]*Math.PI/180)*Math.cos(b[0]*Math.PI/180)*
      Math.sin(dLo/2)*Math.sin(dLo/2);return 2*R*Math.asin(Math.sqrt(h));}
  function itemCoords(it){
    if(it.coords)return{coords:it.coords,level:'address'};
    var k=norm(it.city)+'|'+norm(it.country);
    if(CITIES[k])return{coords:CITIES[k],level:'city'};
    if(COUNTRIES[norm(it.country)])return{coords:COUNTRIES[norm(it.country)],level:'country'};
    return null;
  }
  function resolveDestination(query, items){
    var q=norm(query); if(!q)return null;
    if(ALIASES[q])return{city:ALIASES[q][0],country:ALIASES[q][1],label:query,matched:'alias'};
    var cities={},countries={};
    (items||[]).forEach(function(it){
      if(it.city)cities[norm(it.city)]={city:it.city,country:it.country};
      if(it.country)countries[norm(it.country)]=it.country;
      if(it.region)cities[norm(it.region)]=cities[norm(it.region)]||{city:'',country:it.country,region:it.region};
    });
    if(cities[q])return{city:cities[q].city,country:cities[q].country,region:cities[q].region||'',label:query,matched:'city'};
    if(countries[q])return{city:'',country:countries[q],label:query,matched:'country'};
    var part=Object.keys(cities).filter(function(k){return k.indexOf(q)===0||q.indexOf(k)===0;})[0];
    if(part)return{city:cities[part].city,country:cities[part].country,label:query,matched:'partial'};
    return{city:'',country:'',label:query,matched:'none'};
  }
  function nearbyEstablishments(items, dest, coords, filters){
    filters=filters||{};
    var rows=(items||[]).filter(function(it){
      if(filters.type&&it.type!==filters.type)return false;
      if(filters.meatDairy&&norm(it.meatDairy).indexOf(filters.meatDairy)===-1)return false;
      return true;
    }).map(function(it){
      var c=itemCoords(it), dist=null, level=null;
      if(coords&&c){dist=haversineKm(coords,c.coords);level=c.level;}
      it._tl=trafficLight(it,filters.today);
      var local=dest&&((dest.city&&norm(it.city)===norm(dest.city))||
        (dest.region&&norm(it.region)===norm(dest.region))||
        (!dest.city&&dest.country&&norm(it.country)===norm(dest.country)));
      var sameCountry=dest&&dest.country&&norm(it.country)===norm(dest.country);
      return{item:it,distKm:dist,distMi:dist==null?null:dist*0.621371,
        distLevel:level,local:!!local,sameCountry:!!sameCountry,tl:it._tl};
    });
    if(filters.color)rows=rows.filter(function(r){return r.tl.color===filters.color;});
    if(coords&&filters.radiusMiles)
      rows=rows.filter(function(r){return r.distMi!=null&&r.distMi<=filters.radiusMiles;});
    if(coords){var rank={green:0,yellow:1,red:2};
      rows.sort(function(a,b){
        if(filters.sort==='green'&&rank[a.tl.color]!==rank[b.tl.color])
          return rank[a.tl.color]-rank[b.tl.color];
        if(a.distKm==null)return 1; if(b.distKm==null)return -1; return a.distKm-b.distKm;});
      return rows;}
    rows=rows.filter(function(r){return r.local||r.sameCountry;});
    var rank2={green:0,yellow:1,red:2};
    rows.sort(function(a,b){
      if(filters.sort==='green'&&rank2[a.tl.color]!==rank2[b.tl.color])
        return rank2[a.tl.color]-rank2[b.tl.color];
      return (b.local-a.local)||String(a.item.name).localeCompare(String(b.item.name));});
    return rows;
  }
  function localAgencies(agData, dest, estRows){
    var out=[],seen={};
    function push(a){var k=norm(a.name);if(!k||seen[k])return;seen[k]=1;out.push(a);}
    /* Certifiers of the local places first (e.g. Chabad of Cabo). */
    (estRows||[]).forEach(function(r){
      if(!r.local&&!r.sameCountry)return;
      var c=r.item.certifier;
      if(c&&norm(c)!=='unknown'&&norm(c)!=='none')push({name:c,tags:['Certifies places listed here'],
        note:'Named as certifier on local establishment listings — verify current certificate on site.',
        sourceUrl:'',sealImage:''});
    });
    if(agData&&dest&&(dest.city||dest.country)){
      (agData.agencies||[]).forEach(function(a){
        var hay=norm([a.name,a.city,a.region,a.country,a.address].join(' '));
        if((dest.city&&hay.indexOf(norm(dest.city))!==-1)||
           (dest.country&&norm(a.country)===norm(dest.country)))
          push({name:a.name,tags:['✓ Recommended — cRc acceptable list'],
            note:[a.city,a.region,a.country].filter(Boolean).join(', '),
            sourceUrl:'https://consumer.crckosher.org/acceptable-kashrus-agencies/',
            sealImage:a.symbolImage||''});
      });
      (agData.notOnCrcList||[]).forEach(function(a){
        var hay=norm([a.symbol,a.agency,a.city,a.country].join(' '));
        var cityHit=dest.city&&hay.indexOf(norm(dest.city))!==-1;
        var countryHit=dest.country&&hay.indexOf(norm(dest.country))!==-1;
        if(cityHit||countryHit){
          var tags=[];
          if(a.groupVerdict==='recommended')tags.push('Recommended (source on card)');
          else if(a.groupVerdict==='not-recommended')tags.push('Not recommended (source on card)');
          else tags.push('No ruling on record — ask a rabbi');
          (a.sourceApprovals||[]).forEach(function(s){tags.push('✓ Approved by '+s);});
          push({name:a.symbol,tags:tags,note:String(a.agency||'').slice(0,180),
            sourceUrl:a.sourceUrl||'',sealImage:a.symbolImage||''});
        }
      });
    }
    return out.slice(0,40);
  }
  function localResources(resourceLinks, dest){
    if(!dest||(!dest.city&&!dest.country))return[];
    var keys=[norm(dest.country),norm(dest.city)].filter(Boolean);
    if(norm(dest.country)==='united kingdom')keys.push('uk','london','klbd');
    if(norm(dest.country)==='usa')keys.push('us —','usa');
    if(norm(dest.country)==='mexico')keys.push('kmd','kosher maguen','ka kosher');
    if(norm(dest.country)==='israel')keys.push('kosharot','chief rabbinate','jerusalem rabanut');
    return (resourceLinks||[]).filter(function(r){
      var hay=norm(r.title+' '+r.note);
      return keys.some(function(k){return k&&hay.indexOf(k)!==-1;});
    }).slice(0,30);
  }
  function destinationPrompt(dest){
    var place=dest?([dest.city,dest.country].filter(Boolean).join(', ')||dest.label):'';
    return 'Research kosher options in '+place+' for me.\n\n'+
      'Stage 1 — search deeply within the Is It Kosher? web app resources first (fetch https://is-it-kosher.netlify.app/ — Establishments, Agencies list, Resources, Produce, No Hechsher Needed and Alcohol sections are in that page; also https://is-it-kosher.netlify.app/establishments.js and https://is-it-kosher.netlify.app/data/agencies.json). App data is a dated snapshot; absence from the app is not a rejection.\n\n'+
      'Stage 2 — then research beyond the app:\n'+
      '1. Kosher restaurants, groceries, bakeries, caterers and hotels in/near '+place+', with branch address, meat/dairy/pareve, certifying agency, certificate status/expiry and stated standards (glatt, chalav Yisroel, pas Yisroel, bishul Yisroel, yoshon, mevushal, mashgiach). Branch-specific — do not rely on another branch or an old listing.\n'+
      '2. Local certifying agencies and who approves them (cRc, Kosharot, COR, Seattle Vaad, KA, Chief Rabbinate import list, agency official site), with date and scope. Absence from a list is not a rejection.\n'+
      '3. Local kosher product lists, especially products approved without a seal on the label, and locally important practice (chalav/pas norms, Shabbat/hotel arrangements) only where sourced.\n'+
      'Cite a source link for every claim. "Not found / unknown" does not mean not kosher. End with what remains unknown and whether I should ask a rabbi.';
  }
  var api={CITIES:CITIES,COUNTRIES:COUNTRIES,ALIASES:ALIASES,NOTES:NOTES,CHECKED:CHECKED,
    norm:norm,haversineKm:haversineKm,itemCoords:itemCoords,
    resolveDestination:resolveDestination,nearbyEstablishments:nearbyEstablishments,
    localAgencies:localAgencies,localResources:localResources,destinationPrompt:destinationPrompt,
    RED_PLACES:RED_PLACES,trafficLight:trafficLight,parseCertExpiry:parseCertExpiry,standardsText:standardsText};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.KosherLocal=api;

  /* ---------- UI (browser only) ---------- */
  if(typeof document==='undefined'||!document.getElementById)return;
  var K=root.KosherEstablishments;
  var state={dest:null,coords:null,agData:null,agTried:false,limit:30};
  function resourceLinksFromDom(){
    var sec=document.getElementById('resourcesSection');if(!sec)return[];
    return Array.prototype.map.call(sec.querySelectorAll('.resource-list li'),function(li){
      var a=li.querySelector('a'),span=li.querySelector('span');
      return{title:a?a.textContent:'',url:a?a.href:'',note:span?span.textContent:''};
    }).filter(function(r){return r.url;});
  }
  function ensureAgencies(cb){
    if(state.agData||state.agTried){cb();return;}
    state.agTried=true;
    fetch('data/agencies.json').then(function(r){return r.json();})
      .then(function(d){state.agData=window.joinDoubles?window.joinDoubles(d):d;cb();}).catch(function(){cb();});
  }
  function distLabel(r){
    if(r.distMi==null)return'';
    var mi=r.distMi<10?r.distMi.toFixed(1):String(Math.round(r.distMi));
    return ' · ~'+mi+' mi'+(r.distLevel==='country'?' (approx., country-level)':' (approx.)');
  }
  function sourceOf(it){
    if(it.sourceUrl)return{name:it.sourceName||'Source',url:it.sourceUrl};
    var src=K&&K.sources?K.sources[it.source]:null;
    return src?{name:src.name,url:src.url}:null;
  }
  function estRowHtml(r){
    var it=r.item,tl=r.tl||trafficLight(it),src=sourceOf(it);
    var phone=it.phone?'<a href="tel:'+esc(String(it.phone).replace(/[^+0-9]/g,''))+'">'+esc(it.phone)+'</a>'
      :'Phone not listed';
    return '<article class="est-card"><h3><span class="tl tl-'+tl.color+'" aria-hidden="true">'+
      tl.icon+'</span> '+esc(it.name)+'</h3>'+
      '<p class="tl-label tl-text-'+tl.color+'"><strong>'+esc(tl.label)+'</strong></p><p>'+
      esc([it.address,it.city,it.region,it.country].filter(Boolean).join(', '))+
      ' · '+esc(it.type)+(it.meatDairy?' · '+esc(it.meatDairy):'')+esc(distLabel(r))+'</p>'+
      /* Answer-first honesty: "Certified by X" only when current.
         Unknown/expired/decertified listings name the certifier as
         listed, never as a present certification. */
      (tl.color==='green'
        ?'<p><strong>Certified by '+esc(it.certifier)+'</strong>'+
          (it.covers?' · '+esc(it.covers):'')+'</p>'
        :tl.color==='red'
        ?'<p>'+esc(it.certNote||it.covers||'')+'</p>'
        :'<p><strong>Certifier as listed: '+
          esc(it.certifier&&norm(it.certifier)!=='unknown'&&norm(it.certifier)!=='none'
            ?it.certifier:'not stated by source')+'</strong>'+
          (it.covers?' · '+esc(it.covers):'')+'</p>')+
      '<p>'+esc(standardsText(it))+'</p>'+
      '<p>Call: '+phone+'</p>'+
      (src?'<p class="hint">Source: <a href="'+esc(src.url)+'" target="_blank" rel="noopener noreferrer">'+
        esc(src.name)+'</a> · checked '+CHECKED+'</p>':'')+
      '</article>';
  }
  function render(){
    var box=document.getElementById('localResults');if(!box||!K)return;
    var dest=state.dest,coords=state.coords;
    if(!dest&&!coords){box.innerHTML='';return;}
    var radiusEl=document.getElementById('localRadius');
    var radius=radiusEl?Number(radiusEl.value||10):10;
    /* Radius origin: user location, else destination city centroid.
       Country-only destination: no radius (whole-country list). */
    var origin=coords;
    if(!origin&&dest&&dest.city){
      var ck=norm(dest.city)+'|'+norm(dest.country);
      if(CITIES[ck])origin=CITIES[ck];
    }
    var filters={type:(document.getElementById('localType')||{}).value||'',
      meatDairy:(document.getElementById('localMd')||{}).value||'',
      color:(document.getElementById('localColor')||{}).value||'',
      sort:(document.getElementById('localSort')||{}).value||'distance',
      radiusMiles:origin?radius:0};
    var rows=nearbyEstablishments(K.items.concat(RED_PLACES),dest,origin,filters);
    var shown=rows.slice(0,state.limit||30);
    var counts={green:0,yellow:0,red:0};
    rows.forEach(function(r){counts[r.tl.color]++;});
    var place=dest?([dest.city,dest.country].filter(Boolean).join(', ')||dest.label):'near you';
    var h='<h3 class="local-place">'+esc(place)+'</h3>';
    if(dest&&dest.matched==='none'&&!coords){
      h+='<p class="result-warning"><strong>Not found in our data.</strong> That does not mean there are no kosher options there — coverage is partial.</p>';
    }
    /* Share with AI up top, not after up to 80 cards. */
    var prompt=destinationPrompt(dest||{label:'my current location'});
    h+='<section class="research-deeper"><h4 class="research-title">Search with AI</h4>'+
      '<button class="ask-btn research-share" type="button" id="localShareAiBtn">Share with AI</button>'+
      '<details class="research-how"><summary>How it works</summary>'+
      '<p class="hint">Opens your phone\'s share options — choose your AI app. '+
      'A ready-made prompt about this place goes with it. Uses your own AI — free. '+
      'Your location is used only on this device to sort nearby places; it is never sent to our server. '+
      'Nothing is sent anywhere until you tap.</p></details></section>';
    h+='<details class="local-block" open><summary>Nearby establishments ('+shown.length+
      (rows.length>shown.length?' of '+rows.length:'')+
      (origin?' within '+radius+' mi':'')+') · ✓ '+counts.green+' · ? '+counts.yellow+
      ' · ✕ '+counts.red+'</summary>';
    h+=shown.length?shown.map(estRowHtml).join(''):
      '<p>None in our data '+(origin?'within '+radius+' mi — try a larger radius. ':'for this place. ')+
      'That does not mean none exist — coverage is partial.</p>';
    /* ws4 v174: cap rendered cards (was 80, or every row for a
       country search) — heavy DOM on a low-memory phone. */
    if(rows.length>shown.length)
      h+='<button class="big-btn" type="button" id="localShowMore">Show more places ('+
        shown.length+' of '+rows.length+' shown)</button>';
    h+='</details>';
    var ags=localAgencies(state.agData,dest,rows);
    h+='<details class="local-block"><summary>Local certifying agencies ('+ags.length+')</summary>';
    h+=ags.length?ags.map(function(a){
      return '<article class="est-card"><h3>'+esc(a.name)+'</h3>'+
        (a.sealImage?'<img class="local-seal" src="'+esc(a.sealImage)+'" alt="" loading="lazy">':'')+
        '<p>'+a.tags.map(esc).join(' · ')+'</p>'+
        (a.note?'<p class="hint">'+esc(a.note)+'</p>':'')+
        (a.sourceUrl?'<p class="hint">Source: <a href="'+esc(a.sourceUrl)+'" target="_blank" rel="noopener noreferrer">'+esc(a.sourceUrl)+'</a></p>':'')+
        '</article>';}).join(''):
      '<p>None in our data for this place. That does not mean none exist.</p>';
    h+='</details>';
    var res=localResources(resourceLinksFromDom(),dest);
    h+='<details class="local-block"><summary>Local product lists &amp; resources ('+res.length+')</summary>';
    h+=res.length?'<ul class="resource-list">'+res.map(function(r){
      return '<li><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.title)+
        '</a><span>'+esc(r.note)+'</span></li>';}).join('')+'</ul>':
      '<p>No country list in our Resources for this place yet.</p>';
    h+='</details>';
    var notes=dest?NOTES[norm(dest.country)]||[]:[];
    if(notes.length){
      h+='<details class="local-block"><summary>Local notes</summary>'+notes.map(function(n){
        return '<p>'+esc(n.text)+'</p><p class="hint">Source: <a href="'+esc(n.url)+
          '" target="_blank" rel="noopener noreferrer">'+esc(n.source)+'</a> · checked '+esc(n.checked)+'</p>';
      }).join('')+'</details>';
    }
    box.innerHTML=h;
    var statusEl=document.getElementById('localStatus');
    if(statusEl)statusEl.textContent=shown.length+' of '+rows.length+
      ' places shown for '+place+'. Coverage is partial — verify the current certificate on site.';
    var moreBtn=document.getElementById('localShowMore');
    if(moreBtn)moreBtn.addEventListener('click',function(){
      state.limit=(state.limit||30)+30;render();
      var nb=document.getElementById('localShowMore');
      if(nb)nb.focus({preventScroll:true});});
    var shareAiBtn=document.getElementById('localShareAiBtn');
    if(shareAiBtn)shareAiBtn.addEventListener('click',function(){
      if(window.shareWithAi){window.shareWithAi(prompt,'Kosher options here',shareAiBtn,'kosher-place',false);return;}
      if(window.shareTextOrCopy){window.shareTextOrCopy(prompt,'Kosher options here','into your AI chat');return;}
      if(navigator.share){navigator.share({title:'Kosher options here',text:prompt}).catch(function(){});return;}
      if(navigator.clipboard)navigator.clipboard.writeText(prompt);
      shareAiBtn.textContent='Prompt copied — paste in your AI app';
    });
  }
  function setDestination(query){
    if(!String(query||'').trim()){
      var status=document.getElementById('localStatus');
      if(status)status.textContent='Type a city or country first — or tap Use my location.';
      var input=document.getElementById('localQuery');
      if(input)input.focus();
      return;
    }
    state.coords=null;state.limit=30;
    state.dest=resolveDestination(query,K?K.items:[]);
    ensureAgencies(render);render();
  }
  function useMyLocation(){
    var status=document.getElementById('localStatus');
    if(!navigator.geolocation){
      if(status)status.textContent='Location is not available in this browser — search a destination instead.';
      return;
    }
    if(status)status.textContent='Asking for location permission…';
    navigator.geolocation.getCurrentPosition(function(pos){
      /* Coordinates stay on device: nearest bundled city centroid only. */
      state.coords=[pos.coords.latitude,pos.coords.longitude];state.limit=30;
      var best=null,bestD=1e18;
      Object.keys(CITIES).forEach(function(k){
        var d=haversineKm(state.coords,CITIES[k]);
        if(d<bestD){bestD=d;best=k;}
      });
      var parts=best?best.split('|'):[];
      var cityName=parts[0]?parts[0].replace(/\b\w/g,function(c){return c.toUpperCase();}):'';
      var countryName=parts[1]?parts[1].replace(/\b\w/g,function(c){return c.toUpperCase();}):'';
      if(countryName==='Usa')countryName='USA';
      if(countryName==='United Kingdom')countryName='United Kingdom';
      state.dest={city:cityName,country:countryName,label:cityName+', '+countryName,matched:'location'};
      if(status)status.textContent='Nearest place in our data: '+state.dest.label+
        ' (~'+Math.round(bestD)+' km). Location stayed on this device.';
      ensureAgencies(render);render();
    },function(err){
      if(status)status.textContent=err&&err.code===1
        ?'Location permission denied — search a destination instead.'
        :err&&err.code===3
        ?'Location timed out — try again, or search a destination instead.'
        :'Location is unavailable right now — search a destination instead.';
    },{timeout:10000});
  }
  /* Lazy-loaded on section open (Dec 21), after establishments.js:
     DOMContentLoaded has already fired, so init now if ready. */
  function initLocalUi(){
    var btn=document.getElementById('localGeoBtn');
    if(btn)btn.addEventListener('click',useMyLocation);
    var input=document.getElementById('localQuery');
    var go=document.getElementById('localGoBtn');
    if(go&&input)go.addEventListener('click',function(){setDestination(input.value);});
    if(input)input.addEventListener('keydown',function(e){
      if(e.key==='Enter')setDestination(input.value);});
    ['localType','localMd','localRadius','localColor','localSort'].forEach(function(id){
      var el=document.getElementById(id);
      if(el)el.addEventListener('change',function(){state.limit=30;render();});
    });
    var list=document.getElementById('localPlaces');
    if(list&&K){
      var seen={},opts=[];
      K.items.forEach(function(it){
        [it.city,it.country].forEach(function(v){
          if(v&&!seen[norm(v)]){seen[norm(v)]=1;opts.push(v);}
        });
      });
      opts.push('Cabo');
      list.innerHTML=opts.sort().map(function(o){
        return '<option value="'+esc(o)+'"></option>';}).join('');
    }
  }
  if(document.readyState==='loading')
    document.addEventListener('DOMContentLoaded',initLocalUi);
  else initLocalUi();
  api._ui={render:render,setDestination:setDestination,useMyLocation:useMyLocation,state:state};
})(typeof window!=='undefined'?window:globalThis);
