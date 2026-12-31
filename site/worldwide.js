/* Country & City kosher (v258): worldwide Chabad/visitor research.
   Trip planning (search/select) + Use my location (tap only, coords
   stay on device, nearest bundled city centroid, nothing sent/stored).
   Attribution is exact: lists != recommends != supervises; every
   record here is Check — a listing never greens a place or seal. */
(function(root){
'use strict';
var DATA=null,loading=null;
var BADGE={lists:'Lists',supervises:'Supervises',certifies:'Certifies',recommends:'Recommends (source wording)',does_not_endorse:'Does not endorse',warns:'Warning / disclaimer',authorizes:'Authorizes (scope as stated)',only_if_named_stamp:'Only if named stamp present',gap_no_official_page:'No official visitor page found',aggregator_lead_unverified:'Aggregator lead — unverified',provides_own_meals:'Provides own meals',historical:'Historical — re-verify',unknown:'Attribution unclear'};
/* Approximate centroids for nearest-city matching only. */
var COORDS={'cabo san lucas|mexico':[22.89,-109.92],'cancun|mexico':[21.16,-86.85],'mexico city|mexico':[19.43,-99.13],'isla mujeres|mexico':[21.23,-86.73],'puerto vallarta|mexico':[20.65,-105.23],
'seattle|usa':[47.61,-122.33],'new york|usa':[40.71,-74.01],'los angeles|usa':[34.05,-118.24],'miami|usa':[25.76,-80.19],'chicago|usa':[41.88,-87.63],'boston|usa':[42.36,-71.06],'houston|usa':[29.76,-95.37],'dallas|usa':[32.78,-96.8],'atlanta|usa':[33.75,-84.39],'las vegas|usa':[36.17,-115.14],'denver|usa':[39.74,-104.99],'phoenix|usa':[33.45,-112.07],'portland|usa':[45.52,-122.68],'baltimore|usa':[39.29,-76.61],'philadelphia|usa':[39.95,-75.17],'washington|usa':[38.91,-77.04],
'toronto|canada':[43.65,-79.38],'montreal|canada':[45.5,-73.57],'vancouver|canada':[49.28,-123.12],'ottawa|canada':[45.42,-75.7],
'jerusalem|israel':[31.77,35.21],'tel aviv|israel':[32.09,34.78],'haifa|israel':[32.79,34.99],'eilat|israel':[29.56,34.95],'netanya|israel':[32.32,34.86],'beersheba|israel':[31.25,34.79],
'london|united kingdom':[51.51,-0.13],'manchester|united kingdom':[53.48,-2.24],'paris|france':[48.86,2.35],'rome|italy':[41.9,12.5],'milan|italy':[45.46,9.19],'venice|italy':[45.44,12.32],'madrid|spain':[40.42,-3.7],'barcelona|spain':[41.39,2.17],'berlin|germany':[52.52,13.4],'munich|germany':[48.14,11.58],'amsterdam|netherlands':[52.37,4.9],'antwerp|belgium':[51.22,4.4],'brussels|belgium':[50.85,4.35],'vienna|austria':[48.21,16.37],'zurich|switzerland':[47.38,8.54],'geneva|switzerland':[46.2,6.14],'prague|czechia':[50.08,14.44],'budapest|hungary':[47.5,19.04],'warsaw|poland':[52.23,21.01],'athens|greece':[37.98,23.73],'lisbon|portugal':[38.72,-9.14],'dublin|ireland':[53.35,-6.26],'stockholm|sweden':[59.33,18.07],'copenhagen|denmark':[55.68,12.57],'moscow|russia':[55.76,37.62],'kyiv|ukraine':[50.45,30.52],'istanbul|turkey':[41.01,28.98],
'dubai|united arab emirates':[25.2,55.27],'bangkok|thailand':[13.76,100.5],'singapore|singapore':[1.35,103.82],'hong kong|hong kong sar, china':[22.32,114.17],'tokyo|japan':[35.68,139.69],'seoul|south korea':[37.57,126.98],'mumbai|india':[19.08,72.88],'delhi|india':[28.61,77.21],'sydney|australia':[-33.87,151.21],'melbourne|australia':[-37.81,144.96],'perth|australia':[-31.95,115.86],'auckland|new zealand':[-36.85,174.76],
'johannesburg|south africa':[-26.2,28.05],'cape town|south africa':[-33.92,18.42],'casablanca|morocco':[33.57,-7.59],'marrakech|morocco':[31.63,-7.99],'cairo|egypt':[30.04,31.24],
'buenos aires|argentina':[-34.6,-58.38],'sao paulo|brazil':[-23.55,-46.63],'rio de janeiro|brazil':[-22.91,-43.17],'santiago|chile':[-33.45,-70.67],'bogota|colombia':[4.71,-74.07],'lima|peru':[-12.05,-77.04],'panama city|panama':[8.98,-79.52],'san jose|costa rica':[9.93,-84.09],'havana|cuba':[23.11,-82.37],'kingston|jamaica':[17.99,-76.79],'nassau|bahamas':[25.04,-77.35],'santo domingo|dominican republic':[18.49,-69.93]};
function norm(s){return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function safe(u){return /^https?:\/\//i.test(String(u||''))?String(u):'';}
function badges(list){return (list||[]).map(function(b){return '<span class="badge unknown">'+esc(BADGE[b]||b)+'</span>';}).join(' ');}
function hav(a,b){var R=6371,dLa=(b[0]-a[0])*Math.PI/180,dLo=(b[1]-a[1])*Math.PI/180,h=Math.sin(dLa/2)*Math.sin(dLa/2)+Math.cos(a[0]*Math.PI/180)*Math.cos(b[0]*Math.PI/180)*Math.sin(dLo/2)*Math.sin(dLo/2);return 2*R*Math.asin(Math.sqrt(h));}
function nearestCity(lat,lon){
 var best=null;
 Object.keys(COORDS).forEach(function(k){var p=k.split('|'),d=hav([lat,lon],COORDS[k]);
  if(!best||d<best.km)best={city:p[0],country:p[1],km:d};});
 if(!best||!DATA)return best;
 /* Resolve to dataset labels (case-insensitive); fall back to country. */
 var countries=Object.keys(DATA.countries),ck=countries.find(function(c){return norm(c)===best.country;});
 if(!ck)return best;
 var cities=Object.keys(DATA.countries[ck].cities),city=cities.find(function(c){return norm(c)===best.city;})
   ||cities.find(function(c){return norm(c).indexOf(best.city)!==-1;});
 return{country:ck,city:city||'',km:best.km};
}
function load(){
 if(DATA)return Promise.resolve(DATA);
 if(loading)return loading;
 loading=fetch('data/visitor-worldwide.json?v=258').then(function(r){if(!r.ok)throw new Error(r.status);return r.json();})
  .then(function(d){DATA=d;return d;});
 return loading;
}
function sourceHtml(s){
 var u=safe(s.url);
 return '<li>'+(u?'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(s.center||s.title||u)+'</a>':esc(s.center||'Source'))
  +' '+badges(s.attribution_badges)
  +(s.accessed?'<br><span class="meta">Checked '+esc(s.accessed)+(s.page_date?' · page date '+esc(s.page_date):'')+'</span>':'')
  +((s.disclaimers||[]).length?'<br><span class="meta">'+esc(s.disclaimers.join(' '))+'</span>':'')+'</li>';
}
function placeHtml(e){
 var urls=(e.source_urls||[]).map(safe).filter(Boolean);
 return '<li><strong>'+esc(e.name||'(name not stated in source)')+'</strong>'
  +(e.type?' — '+esc(e.type):'')+' '+badges(e.attribution_badges)
  +(e.certifier_as_stated?'<br><span class="meta">Certifier as stated: '+esc(e.certifier_as_stated)+'</span>':'')
  +(e.notes?'<br><span class="meta">'+esc(e.notes)+'</span>':'')
  +(urls.length?'<br>'+urls.map(function(u){return '<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Source</a>';}).join(' · '):'')
  +'</li>';
}
function agencyHtml(a){
 return '<li><strong>'+esc(a.symbol||a.name||'')+'</strong>'+(a.name&&a.symbol?' — '+esc(a.name):'')
  +' <span class="badge unknown">Check needed</span>'
  +(a.visitor_note?'<br><span class="meta">'+esc(a.visitor_note)+'</span>':'')
  +(a.certifying_rabbi?'<br><span class="meta">Rabbi: '+esc(a.certifying_rabbi)+'</span>':'')+'</li>';
}
function renderPlace(country,city){
 var box=document.getElementById('worldResults');if(!box||!DATA)return;
 var c=DATA.countries[country];if(!c){box.innerHTML='<p class="hint">No information found for that place yet — that does not mean no kosher options exist there.</p>';return;}
 var cityNames=city?[city]:Object.keys(c.cities);
 var h='<h3>'+esc(city?city+', '+country:country)+'</h3>'
  +'<p class="hint">Researched Dec 30, 2026 from Chabad/visitor sources. Listing is not a recommendation unless the source says so; verify the current certificate on site. Check needed for every place/seal below unless the app verdict for that exact seal says otherwise.</p>';
 cityNames.forEach(function(cn){
  var v=c.cities[cn];if(!v)return;
  if(!city)h+='<h4>'+esc(cn)+'</h4>';
  if((v.sources||[]).length)h+='<p><strong>Visitor guides &amp; sources</strong></p><ul>'+v.sources.map(sourceHtml).join('')+'</ul>';
  if((v.establishments||[]).length)h+='<p><strong>Kosher places listed</strong></p><ul>'+v.establishments.map(placeHtml).join('')+'</ul>';
  if((v.agencies||[]).length)h+='<p><strong>Certifications mentioned</strong></p><ul>'+v.agencies.map(agencyHtml).join('')+'</ul>';
  if((v.products||[]).length)h+='<p><strong>Products listed for specific stores</strong></p><ul>'+v.products.slice(0,80).map(function(p){
    return '<li>'+esc(p.product||'')+(p.agency_as_stated?' — '+esc(p.agency_as_stated):'')+(p.store?' ('+esc(p.store)+')':'')+' <span class="badge unknown">Check exact product/stamp</span></li>';}).join('')+'</ul>'
    +(v.products.length>80?'<p class="hint">Showing 80 of '+v.products.length+' product entries; see source list for the rest.</p>':'');
  if(!(v.sources||[]).length&&!(v.establishments||[]).length&&!(v.agencies||[]).length)
   h+='<p class="hint">No visitor information found for this city yet.</p>';
 });
 box.innerHTML=h;
}
function fillCities(country){
 var sel=document.getElementById('worldCity');if(!sel||!DATA)return;
 var cities=country&&DATA.countries[country]?Object.keys(DATA.countries[country].cities).sort():[];
 sel.innerHTML='<option value="">All cities / areas</option>'+cities.map(function(c){return '<option>'+esc(c)+'</option>';}).join('');
}
function search(q){
 q=norm(q);if(!q||!DATA)return null;
 var countries=Object.keys(DATA.countries);
 var c=countries.find(function(x){return norm(x)===q;});
 if(c)return{country:c,city:''};
 for(var i=0;i<countries.length;i++){
  var cities=Object.keys(DATA.countries[countries[i]].cities);
  var city=cities.find(function(x){return norm(x)===q;})||cities.find(function(x){return norm(x).indexOf(q)!==-1;});
  if(city)return{country:countries[i],city:city};
 }
 c=countries.find(function(x){return norm(x).indexOf(q)!==-1;});
 return c?{country:c,city:''}:null;
}
function init(){
 return load().then(function(){
  var cs=document.getElementById('worldCountry');
  if(cs&&!cs.options.length){
   cs.innerHTML='<option value="">Choose a country…</option>'+Object.keys(DATA.countries).sort().map(function(c){
    var n=DATA.countries[c].counts||{};
    return '<option value="'+esc(c)+'">'+esc(c)+' ('+(n.cities||0)+' cities)</option>';}).join('');
   cs.addEventListener('change',function(){fillCities(cs.value);if(cs.value)renderPlace(cs.value,'');});
   var city=document.getElementById('worldCity');
   if(city)city.addEventListener('change',function(){if(cs.value)renderPlace(cs.value,city.value);});
   var go=document.getElementById('worldGoBtn'),q=document.getElementById('worldQuery');
   var doSearch=function(){var r=search(q.value),st=document.getElementById('worldStatus');
    if(!r){if(st)st.textContent='No match found — try a country or city name. Not found here does not mean no kosher options exist there.';return;}
    cs.value=r.country;fillCities(r.country);
    if(city)city.value=r.city||'';
    if(st)st.textContent='';
    renderPlace(r.country,r.city);};
   if(go)go.addEventListener('click',doSearch);
   if(q)q.addEventListener('keydown',function(e){if(e.key==='Enter')doSearch();});
   var geo=document.getElementById('worldGeoBtn');
   if(geo)geo.addEventListener('click',function(){
    var st=document.getElementById('worldStatus');
    if(!navigator.geolocation){if(st)st.textContent='Location is not available on this device — search your city instead.';return;}
    if(st)st.textContent='Finding your location…';
    navigator.geolocation.getCurrentPosition(function(pos){
     var r=nearestCity(pos.coords.latitude,pos.coords.longitude);
     if(!r||!r.country){if(st)st.textContent='Could not match your location to a place in our data — search your city instead.';return;}
     cs.value=r.country;fillCities(r.country);if(city)city.value=r.city||'';
     if(st)st.textContent='Nearest place in our data: '+(r.city?r.city+', ':'')+r.country+' (about '+Math.round(r.km)+' km away). Your coordinates stayed on this device.';
     renderPlace(r.country,r.city);
    },function(){if(st)st.textContent='Location was not shared — search your city or destination instead.';},
    {timeout:10000,maximumAge:300000});
   });
  }
  return true;
 });
}
root.KosherWorldwide={init:init,renderPlace:renderPlace,_search:search,_nearest:nearestCity,_load:load};
})(typeof window!=='undefined'?window:globalThis);
