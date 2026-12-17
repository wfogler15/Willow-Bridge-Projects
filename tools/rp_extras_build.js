const MON={};try{for(const x of require('./monthly.json').props){MON[String(x.realpage_id)]={oc:x.data&&x.data.s&&x.data.s.oc,units:x.attrs&&x.attrs.units}}}catch(e){console.error('no monthly',e.message)}
const X=require('xlsx'),fs=require('fs');const up='/mnt/user-data/uploads/';
const ser=(n)=>{if(n==null||n==='')return null;if(typeof n==='number'){const d=X.SSF.parse_date_code(n);return `${d.y}-${String(d.m).padStart(2,'0')}`}return String(n)};
const num=(v)=>v==null||v===''?null:(typeof v==='number'?v:(isNaN(+v)?null:+v));
const rd=(f,s)=>{const wb=X.readFile(up+f);return X.utils.sheet_to_json(wb.Sheets[s||wb.SheetNames[0]],{header:1,defval:null})};
const out={};
// asset class: last 20 quarters
{const r=rd('9e289c2a-Quarterly_Asset_Class_Performance__Denver-Aurora-Centennial__CO.xlsx');const H=r[2];const ix=(n)=>H.indexOf(n);
 const per=[...new Set(r.slice(3).map(x=>x[0]))];const keep=per.slice(-20);const geos={};
 const F={eR:'Effective Rent',eS:'Effective RPSF',oc:'Occupancy',cR:'Concession (% of Asking Rent)',cD:'Concession ($)',yR:'YOY Effective Rent Change',n:'Units Sampled'};
 for(const x of r.slice(3)){const qi=keep.indexOf(x[0]);if(qi<0)continue;const g=x[3],c={'Class A':'A','Class B':'B','Class C':'C','Totals':'T'}[x[5]];if(!c)continue;
  const o=((geos[g]=geos[g]||{})[c]=geos[g][c]||Object.fromEntries(Object.keys(F).map(k=>[k,Array(keep.length).fill(null)])));for(const[k,col]of Object.entries(F))o[k][qi]=num(x[ix(col)]);}
 out.asset_class={periods:keep,geos,asOf:String(r[1][0]).replace(/^Data as of\s*/,'')};}
// lease-up: submarket monthly, last 36 months
{const MON={};try{for(const x of require('./monthly.json').props){MON[String(x.realpage_id)]={oc:x.data&&x.data.s&&x.data.s.oc,units:x.attrs&&x.attrs.units}}}catch(e){}
 const r=rd('1a9e8e17-Lease-Up_Performance__Denver-Aurora-Centennial__CO.xlsx','Market');const months=r[2].slice(3).map(ser);const n=36,s0=months.length-n;
 const M={'Total Properties':'np','Total Units':'u','Total Units Under Construction':'uc','Occupancy Based on Total Units':'oc','Absorption (Units)':'ab','Absorption (Units) Per Property Per Month':'pp','Effective RPSF':'eS','Effective Rent':'eR','Concession (% of Asking Rent)':'cR','Concession ($)':'cD'};
 const geos={};for(const x of r.slice(3)){const k=M[x[2]];if(!k)continue;const g=x[1]||'Market';(geos[g]=geos[g]||{})[k]=x.slice(3+s0).map(num);}
 out.leaseup={months:months.slice(s0),geos,asOf:String(r[1][0]).replace(/^Data as of\s*/,'')};}
// lease-up pace from each building's own months (property sheet): average units leased per leasing property per month, last 36 months
{const r=rd('1a9e8e17-Lease-Up_Performance__Denver-Aurora-Centennial__CO.xlsx','Property');const H=r[2];const m0=6;const months=H.slice(m0).map(ser);const cut=months.length-36;
 const props={};for(const x of r.slice(3)){if(!x[0])continue;const p=props[x[0]]=props[x[0]]||{nm:x[1],sm:x[3],m:{}};p.m[x[5]]=x.slice(m0);}
 const by={};const tot={n:0,s:0};
 for(const p of Object.values(props)){const ab=p.m['Absorption (Units)']||[];let used=false;for(let i=cut;i<months.length;i++){const v=num(ab[i]);if(v==null)continue;const o=by[p.sm]=by[p.sm]||{n:0,s:0,props:0,mo:Array(36).fill(null).map(()=>[0,0])};o.n++;o.s+=v;o.mo[i-cut][0]+=v;o.mo[i-cut][1]++;tot.n++;tot.s+=v;used=true;}if(used)by[p.sm].props++;}
 for(const o of Object.values(by)) o.mo=o.mo.map(([s,n])=>n?+(s/n).toFixed(1):null);
 out.leaseup.bySub=by;out.leaseup.metro=tot;out.leaseup.window=[months[cut],months[months.length-1]];}
// lease-up pace per building: occupied units ÷ months since RealPage's First Move-In date, read when the building reaches 95% occupied
// (or today, Nov 2026, if it hasn't) using the Monthly Property Performance occupancy. RealPage often starts tracking a building mid lease-up, so the first tracked month is NOT
// used as the start. Buildings with a first move-in in the last 36 months and 4+ months of leasing.
{const r=rd('1a9e8e17-Lease-Up_Performance__Denver-Aurora-Centennial__CO.xlsx','Property');const H=r[2];const m0=6;const months=H.slice(m0).map(ser);
 const ym=(s)=>{const m=String(s||'').match(/(\d\d)\/\d\d\/(\d{4})/);return m?m[2]+'-'+m[1]:null};
 const mdiff=(a,b)=>(+b.slice(0,4)-+a.slice(0,4))*12+(+b.slice(5)-+a.slice(5));
 const props={};for(const x of r.slice(3)){if(!x[0])continue;const p=props[x[0]]=props[x[0]]||{id:String(x[0]),nm:x[1],sm:x[3],info:{},m:{}};if(x[4]){const mm=String(x[4]).match(/^([^:]+):\s*(.*)$/);if(mm)p.info[mm[1].trim()]=mm[2].trim();}if(x[5])p.m[x[5]]=x.slice(m0);}
 const asOf=months[months.length-1];const cutoff=(()=>{const y=+asOf.slice(0,4),m=+asOf.slice(5);const t=y*12+m-1-36;return Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0')})();
 const B=[];for(const p of Object.values(props)){const fm=ym(p.info['First Move-In']);if(!fm||fm<cutoff)continue;const oc=(p.m['Occupancy Based on Total Units']||[]).map(num),tu=(p.m['Total Units']||[]).map(num);
  // occupancy path: the Monthly Property Performance file (runs to today; the lease-up report drops a building when RealPage calls it
  // stabilized, often well short of 95%), falling back to the lease-up report's own series when the property isn't in the monthly file
  const MP=MON[p.id];let ser2=null;
  if(MP&&MP.oc){const st=MP.oc.s;const y0=Math.floor(st/100),m0=st%100;ser2=MP.oc.v.map((v,i)=>{const t=y0*12+m0-1+i;return[Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0'),num(v)]}).filter(x=>x[1]!=null&&x[0]>=fm);}
  if(!ser2||!ser2.length)ser2=months.map((mm,i)=>[mm,oc[i]]).filter(x=>x[1]!=null&&x[0]>=fm);
  if(!ser2.length)continue;
  const hit=ser2.find(x=>x[1]>=0.95);const endP=hit||ser2[ser2.length-1];
  const units=(MP&&MP.units)||tu.filter(v=>v).pop();const mo=mdiff(fm,endP[0])+1;if(!units||mo<4)continue;
  B.push({id:p.id,nm:p.nm,sm:p.sm,u:units,s:fm,e:endP[0],mo,oc:+endP[1].toFixed(3),pace:+(endP[1]*units/mo).toFixed(1),done:!!hit,src:MP&&MP.oc?'monthly':'leaseup'});}
 out.leaseup.buildings=B;out.leaseup.buildingsSince=cutoff;}
// deliveries summary
{const r=rd('bf6c0ea2-Pipeline_Deliveries__Denver-Aurora-Centennial__CO.xlsx','Delivery Summary');const H=r[2].map(h=>String(h).replace(/\n/g,' '));const qs=H.slice(3).filter(h=>/^\dQ\d\d$/.test(h));const ys=H.slice(3).filter(h=>/^\d{4}$/.test(h));const geos={};
 for(const x of r.slice(3)){if(!x[2])continue;geos[x[2]]={q:qs.map(q=>num(x[H.indexOf(q)])||0),y:Object.fromEntries(ys.map(y=>[y,num(x[H.indexOf(y)])||0]))};}
 out.deliveries={quarters:qs,years:ys,geos,asOf:String(r[1][0]).replace(/^Data as of\s*/,'')};}
// pipeline projects
{const r=rd('564c1989-Pipeline_Project_Details__Denver-Aurora-Centennial__CO.xlsx');const H=r[2];const g=(x,n)=>x[H.indexOf(n)];
 out.pipeline={asOf:String(r[1][0]).replace(/^Data as of\s*/,''),projects:r.slice(3).filter(x=>x[0]).map(x=>({id:String(x[0]),st:g(x,'Property Status'),nm:g(x,'Property Name'),ad:g(x,'Address'),ci:g(x,'City'),zip:g(x,'ZIP Code'),la:num(g(x,'Latitude')),ln:num(g(x,'Longitude')),sm:g(x,'Submarket'),u:num(g(x,'Total Units')),fl:num(g(x,'Stories')),ty:g(x,'Property Structure'),cs:ser(g(x,'Construction Start Date')),ls:ser(g(x,'Leasing Start Date')),cf:ser(g(x,'Construction Finish Date')),dv:g(x,'Developer')}))};}
// zips from the boundaries PDF
{const txt=`1|Downtown/Highlands/Lincoln Park|80202,80204,80211,80281,80293,80294
2|Five Points/Capitol Hill/Cherry Creek|80203,80205,80206,80209,80218,80264
3|South Denver/Englewood|80110,80113,80210,80219,80223,80236
4|South Lakewood|80226,80227,80228,80232,80235
5|North Lakewood/Wheat Ridge|80033,80212,80214,80215
6|Arvada/Golden|80002,80003,80004,80005,80007,80401,80403,80422,80425,80427,80436,80438,80439,80444,80448,80452,80453,80454,80457,80474,80476
7|Westminster|80030,80031,80221,80234,80260
8|Broomfield|80020,80021,80023
9|Thornton/Northglenn|80229,80233,80241,80602
10|Northeast Denver|80022,80024,80207,80216,80220,80230,80238,80239,80249,80601,80640
11|Glendale|80222,80224,80246
12|Southeast Denver|80231,80247
13|North Aurora|80010,80011,80017,80045
14|Southwest Aurora|80012,80014
15|Southeast Aurora/East Arapahoe County|80013,80015,80016,80018,80019,80101,80102,80103,80105,80136,80137,80830,80835
16|Tech Center|80111,80112,80237
17|Littleton|80120,80121,80122,80123,80127,80128,80420,80421,80432,80433,80440,80449,80456,80465,80470,80475,80820,80827
18|Highlands Ranch|80124,80125,80126,80129,80130,80131
19|Parker/Castle Rock|80104,80107,80108,80109,80116,80117,80118,80134,80135,80138`;
 out.zips={geos:Object.fromEntries(txt.split('\n').map(l=>{const[n,g,z]=l.split('|');return[g,{n:+n,z:z.split(',')}]}))};}
fs.writeFileSync('rp_extras_denver.json',JSON.stringify(out));
for(const k in out)console.log(k,JSON.stringify(out[k]).length);
console.log(Object.keys(out.asset_class.geos).length, Object.keys(out.leaseup.geos), out.deliveries.quarters.join(','));
