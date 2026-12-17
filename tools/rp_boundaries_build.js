const turf=require('@turf/turf'),fs=require('fs');
const Z=JSON.parse(fs.readFileSync('co_zips.json'));const byZip={};Z.features.forEach(f=>byZip[f.properties.ZCTA5CE10]=f);
const X=JSON.parse(fs.readFileSync('/home/claude/rp/rp_extras_denver.json'));const out={type:'FeatureCollection',features:[]};const miss={};
for(const [g,{n,z}] of Object.entries(X.zips.geos)){let u=null;for(const zip of z){const f=byZip[zip];if(!f){(miss[g]=miss[g]||[]).push(zip);continue;}u=u?turf.union(u,f):f;}
 if(!u)continue;let s=turf.simplify(u,{tolerance:0.0012,highQuality:true});s=turf.truncate(s,{precision:4});s.properties={sm:g,n};out.features.push(s);}
fs.writeFileSync('denver_submarkets.geojson',JSON.stringify(out));console.log('features',out.features.length,'bytes',JSON.stringify(out).length,'missing',JSON.stringify(miss));
