"use client";
import {useEffect,useMemo,useState} from "react";
import {supabase} from "@/lib/supabase/client";
import {SEED_2027,fmtDate,CalEvent,BN_DIGITS,toBengali,hijriParts} from "@/lib/academicCalendar";

const GREG_MONTHS=["জানুয়ারি","ফেব্রুয়ারি","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টেম্বর","অক্টোবর","নভেম্বর","ডিসেম্বর"];
const WEEK=["শনিবার","রবিবার","সোমবার","মঙ্গলবার","বুধবার","বৃহস্পতিবার","শুক্রবার"]; // Sat..Fri
const iso=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const isHoliday=(c:string)=>c.includes("ছুটি");
const isExam=(c:string)=>c==="পরীক্ষা";

const CAL_CSS=`
.cal-card{container-type:inline-size;background:#fff}
.cal-head{display:flex;gap:2.5cqw;align-items:stretch;margin-bottom:1.8cqw}
.cal-banner{position:relative;flex:1.05;display:flex;align-items:center;gap:3cqw;padding:2.8cqw 5cqw 2.8cqw 3.5cqw;color:#fff;min-height:16.5cqw}
.cal-banner>svg{position:absolute;inset:0;width:100%;height:100%}
.cal-banner>*{position:relative;z-index:1}
.cal-icon{position:relative;background:linear-gradient(180deg,#ec0616,#b8000d);border:1cqw solid #ffd400;border-radius:3.2cqw;width:13.5cqw;height:13cqw;flex:none;display:flex;align-items:center;justify-content:center;font-size:9cqw;font-weight:800;line-height:1;padding-top:1.4cqw}
.cal-icon i{position:absolute;top:-2.6cqw;width:1.2cqw;height:4.2cqw;background:linear-gradient(180deg,#fff,#c9c9c9);border-radius:1cqw}
.cal-icon i:first-child{left:27%}.cal-icon i:last-child{left:63%}
.cal-divider{width:.5cqw;height:11cqw;background:#fff;flex:none}
.cal-year{font-size:10.8cqw;font-weight:800;line-height:1;letter-spacing:.4cqw}
.cal-ribbons{flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:2cqw;padding:.6cqw 0}
.cal-ribbon{color:#fff;font-weight:700;text-align:center;padding:2cqw 1cqw 2cqw 5cqw;clip-path:polygon(9% 0,100% 0,100% 100%,0 100%);white-space:nowrap;line-height:1.3}
.cal-ribbon-h{background:linear-gradient(90deg,#045c16,#0a8a24)}
.cal-ribbon-b{background:linear-gradient(90deg,#5d0a0a,#8f1717)}
.cal-week{display:grid;grid-template-columns:repeat(7,1fr);gap:.7cqw;margin-bottom:.7cqw}
.cal-week span{background:linear-gradient(180deg,#06308f,#02195f);color:#fff;font-weight:700;font-size:3.15cqw;text-align:center;padding:2.1cqw 0;border-radius:1.6cqw 1.6cqw .6cqw .6cqw;white-space:nowrap;line-height:1.3}
.cal-week span.fri{background:linear-gradient(180deg,#e30613,#b8000d)}
.cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:.7cqw}
.cal-cell{position:relative;border:.35cqw solid #123a8f;border-radius:1.8cqw;aspect-ratio:1/.96;background:#fff;overflow:hidden;display:flex;align-items:center;justify-content:space-between;padding:0 .9cqw}
.cal-greg{font-size:6.8cqw;font-weight:800;line-height:1;color:#111}
.cal-cell.fri .cal-greg{color:#d8000f}
.cal-stack{display:flex;flex-direction:column;align-items:center;line-height:1.22;font-weight:700;font-size:3.15cqw}
.cal-beng{color:#0a7a28}.cal-hij{color:#7a1030}
.cal-cell.hol{background:linear-gradient(160deg,#f00018,#c40010);border-color:#c40010}
.cal-cell.hol .cal-greg,.cal-cell.hol .cal-beng,.cal-cell.hol .cal-hij{color:#fff}
.cal-cell.exam{background:linear-gradient(160deg,#079a35,#04701f);border-color:#04701f}
.cal-cell.act{background:linear-gradient(160deg,#0757e8,#043ca8);border-color:#043ca8}
.cal-cell.exam .cal-greg,.cal-cell.act .cal-greg{color:#fff;align-self:flex-end;padding-bottom:1.4cqw;position:relative;z-index:2}
.cal-label{position:absolute;top:.8cqw;right:1.5cqw;color:#fff;font-weight:700;font-size:2.85cqw;z-index:2;line-height:1.3}
.cal-cell.act .cal-label{font-size:2.45cqw}
.cal-wave{position:absolute;right:0;bottom:0;width:50%;height:56%;background:#f2f8f0;border-top-left-radius:100% 90%;z-index:1}
.cal-cell.exam .cal-stack,.cal-cell.act .cal-stack{position:relative;z-index:2;align-self:flex-end;padding-bottom:.7cqw;font-size:2.65cqw;line-height:1.15}
.cal-dot{position:absolute;top:1.1cqw;left:1.1cqw;width:1.9cqw;height:1.9cqw;border-radius:50%;background:#16a34a;z-index:2}
.cal-cell.today{box-shadow:inset 0 0 0 .7cqw #2563eb}
.cal-legend{margin-top:2cqw;border:.45cqw solid #0a2472;border-radius:4cqw;display:flex;align-items:center;gap:2.6cqw;padding:1.7cqw 2.4cqw;font-size:3.35cqw;font-weight:700;white-space:nowrap}
.cal-legend .pill{background:linear-gradient(180deg,#06308f,#02195f);color:#fff;border-radius:3.5cqw;padding:.9cqw 3.6cqw}
.cal-legend .item{display:flex;align-items:center;gap:1.2cqw}
.cal-legend .sw{width:7cqw;height:4.2cqw;border-radius:1.2cqw;flex:none}
@media print{.months{grid-template-columns:repeat(3,1fr)!important;max-width:none!important;gap:4mm!important;padding:0!important}.cal-card{break-inside:avoid}}
`;

export default function Page(){
 const [year,setYear]=useState(2027);
 const [events,setEvents]=useState<CalEvent[]>(SEED_2027);
 useEffect(()=>{(async()=>{const {data}=await supabase.from("academic_calendar_events").select("*").eq("year",year).order("start_date");
   setEvents(data&&data.length?data:(year===2027?SEED_2027:[]));})();},[year]);

 // specific (non year-long) events by date
 const byDate=useMemo(()=>{const m=new Map<string,CalEvent[]>();
   for(const e of events){const s=new Date(e.start_date+"T12:00:00"),en=new Date(e.end_date+"T12:00:00");
     if((en.getTime()-s.getTime())/864e5>60)continue;
     for(let d=new Date(s);d<=en;d.setDate(d.getDate()+1)){const k=iso(d);m.set(k,[...(m.get(k)||[]),e]);}}
   return m;},[events]);

 const specific=events.filter(e=>(new Date(e.end_date).getTime()-new Date(e.start_date).getTime())/864e5<=60);
 const holidays=specific.filter(e=>isHoliday(e.category));
 const exams=specific.filter(e=>!isHoliday(e.category));
 const todayIso=iso(new Date());
 const bengYears=[toBengali(new Date(year,0,1)).year,toBengali(new Date(year,11,31)).year];
 const hijriYears=[hijriParts(new Date(year,0,1)).year,hijriParts(new Date(year,11,31)).year];

 const monthNames=(m:number)=>{const first=new Date(year,m,1),last=new Date(year,m+1,0);
   const b1=toBengali(first),b2=toBengali(last),h1=hijriParts(first),h2=hijriParts(last);
   return{beng:`${b1.monthName}${b1.month!==b2.month?" – "+b2.monthName:""} ${BN_DIGITS(b2.year)} বঙ্গাব্দ`,
          hijri:`${h1.month}${h1.month!==h2.month?" – "+h2.month:""} ${BN_DIGITS(h2.year)} হিজরি`};};
 const ribbonSize=(t:string)=>({fontSize:t.length>27?"2.6cqw":t.length>22?"3cqw":"3.5cqw"});

 const table=(title:string,list:CalEvent[],head:string)=>(
  <div className="border-2 border-green-800 rounded overflow-hidden bg-white">
   <h3 className={`text-white font-bold text-center py-1.5 ${head}`}>{title}</h3>
   <table className="w-full text-[13px]"><tbody>
   {list.map((e,i)=><tr key={e.id||i} className={i%2?"bg-green-50":""}>
     <td className="px-2 py-1 font-semibold">{e.title}{e.description?` — ${e.description}`:""}</td>
     <td className="px-2 py-1 whitespace-nowrap">{fmtDate(e.start_date,"gregory")}{e.end_date!==e.start_date?` – ${fmtDate(e.end_date,"gregory")}`:""}</td>
     <td className="px-2 py-1 whitespace-nowrap hidden sm:table-cell">{fmtDate(e.start_date,"beng")}</td>
     <td className="px-2 py-1 whitespace-nowrap hidden md:table-cell">{fmtDate(e.start_date,"islamic")}</td>
   </tr>)}
   {!list.length&&<tr><td className="px-2 py-2">তালিকা এখনো তৈরি হয়নি।</td></tr>}
   </tbody></table></div>);

 return <div className="font-kalpurush bg-[#fdf6e3] min-h-screen py-4 px-2 md:px-4" style={{fontFamily:"'Kalpurush',sans-serif"}}>
  <style>{`@font-face{font-family:'Kalpurush';src:url('/api/font') format('truetype');font-display:swap}.poster,.poster *{font-family:'Kalpurush',sans-serif!important}@media print{@page{size:A3 landscape;margin:6mm}nav,footer{display:none!important}.no-print{display:none!important}body{background:#fff!important}.poster{box-shadow:none!important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}${CAL_CSS}`}</style>
  <div className="no-print max-w-[1400px] mx-auto flex flex-wrap items-center gap-2 mb-3">
    <label className="font-semibold">সাল:</label>
    <input type="number" value={year} onChange={e=>setYear(Number(e.target.value)||2027)} className="border rounded px-3 py-1.5 w-28 bg-white"/>
    <button onClick={()=>window.print()} className="bg-green-700 text-white px-4 py-1.5 rounded font-semibold">🖨️ প্রিন্ট / PDF (A3)</button>
    <span className="text-sm text-gray-600">ছুটি লাল, পরীক্ষা সবুজ, বিশেষ কার্যক্রম নীল। উপরে সবুজ = বাংলা তারিখ, নিচে মেরুন = হিজরি তারিখ। শুক্রবার সাপ্তাহিক ছুটি, শনিবার সাপ্তাহিক পরীক্ষা।</span>
  </div>

  <div className="poster max-w-[1400px] mx-auto bg-[#fffdf5] border-4 border-green-800 rounded-lg shadow-xl overflow-hidden">
   {/* Header like wall poster */}
   <div className="text-center pt-4 px-3">
     <p className="text-lg text-green-900">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p>
     <h1 className="text-3xl md:text-5xl font-extrabold text-red-700 leading-tight">রহিমা জান্নাত মহিলা মাদ্রাসা</h1>
     <p className="text-green-800 font-semibold md:text-lg">হলিধানী বাজার শাখা, ঝিনাইদহ</p>
   </div>
   <div className="bg-green-700 text-yellow-300 text-center font-bold py-1 mt-2 tracking-wide">Rahima Jannat Mohila Madrasa</div>
   <div className="bg-blue-900 text-white flex items-center justify-between gap-2 px-3 py-2">
     <span className="bg-white text-blue-900 font-bold rounded px-2 py-0.5 text-sm md:text-base whitespace-nowrap">{BN_DIGITS(bengYears[0])}–{BN_DIGITS(String(bengYears[1]).slice(2))} বাংলা</span>
     <h2 className="bg-green-600 rounded-full px-4 md:px-8 py-1 text-lg md:text-3xl font-extrabold whitespace-nowrap">একাডেমিক ক্যালেন্ডার – {BN_DIGITS(year)}</h2>
     <span className="bg-white text-blue-900 font-bold rounded px-2 py-0.5 text-sm md:text-base whitespace-nowrap">{BN_DIGITS(hijriYears[0])}–{BN_DIGITS(String(hijriYears[1]).slice(2))} হিজরি</span>
   </div>

   {/* 12 months, reference-poster design */}
   <div className="months grid grid-cols-1 gap-14 max-w-[960px] mx-auto px-2 py-6 md:px-4">
   {GREG_MONTHS.map((gm,m)=>{const names=monthNames(m);
     const first=new Date(year,m,1),days=new Date(year,m+1,0).getDate();
     const lead=(first.getDay()+1)%7; // Sat=0
     const cells:(Date|null)[]=[...Array(lead).fill(null),...Array.from({length:days},(_,i)=>new Date(year,m,i+1))];
     while(cells.length%7)cells.push(null);
     return <div key={m} className="cal-card" aria-label={`${gm} ${BN_DIGITS(year)}`}>
      <div className="cal-head">
        <div className="cal-banner">
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
            <path d="M5,0 H76 Q95,2 87,20 Q81,34 95,40 H5 Q0,40 0,34 V6 Q0,0 5,0 Z" fill="#03206b"/>
            <path d="M76,0 Q95,2 87,20 Q81,34 95,40 L100,40 Q86,33 92,18 Q98,4 84,0 Z" fill="#35b71f"/>
          </svg>
          <span className="cal-icon"><i/><i/>{BN_DIGITS(m+1)}</span>
          <span className="cal-divider"/>
          <span className="cal-year">{BN_DIGITS(year)}</span>
        </div>
        <div className="cal-ribbons">
          <div className="cal-ribbon cal-ribbon-h" style={ribbonSize(names.hijri)}>{names.hijri}</div>
          <div className="cal-ribbon cal-ribbon-b" style={ribbonSize(names.beng)}>{names.beng}</div>
        </div>
      </div>
      <div className="cal-week">
        {WEEK.map((w,i)=><span key={w} className={i===6?"fri":""}>{w}</span>)}
      </div>
      <div className="cal-grid">
      {cells.map((d,i)=>{if(!d)return <div key={i} className="cal-cell"/>;
        const k=iso(d),evs=byDate.get(k)||[],hol=evs.some(e=>isHoliday(e.category)),ex=evs.some(e=>isExam(e.category)),act=!!evs.length&&!hol&&!ex;
        const fri=d.getDay()===5,sat=d.getDay()===6,b=toBengali(d),h=hijriParts(d);
        const cls=hol?"hol":ex?"exam":act?"act":"";
        return <div key={i} title={evs.map(e=>e.title).join(", ")} className={`cal-cell ${cls} ${fri&&!cls?"fri":""} ${k===todayIso?"today":""}`}>
          {(ex||act)&&<><span className="cal-label">{ex?"পরীক্ষা":"বিশেষ কার্যক্রম"}</span><span className="cal-wave"/></>}
          {sat&&!ex&&<span className="cal-dot" title="সাপ্তাহিক পরীক্ষা"/>}
          <span className="cal-greg">{BN_DIGITS(d.getDate())}</span>
          <span className="cal-stack"><span className="cal-beng">{BN_DIGITS(b.day)}</span><span className="cal-hij">{BN_DIGITS(h.day)}</span></span>
        </div>;})}
      </div>
      <div className="cal-legend">
        <span className="pill">সূচক :</span>
        <span className="item"><span className="sw" style={{background:"#e30613"}}/>= বিশেষ ছুটি</span>
        <span className="item"><span className="sw" style={{background:"#079a35"}}/>= পরীক্ষা</span>
        <span className="item"><span className="sw" style={{background:"#0757e8"}}/>= বিশেষ কার্যক্রম</span>
      </div>
     </div>;})}
   </div>

   <div className="flex flex-wrap gap-3 justify-center text-sm font-semibold px-3 pb-2">
     <span className="text-green-700">উপরে সবুজ = বাংলা তারিখ</span>
     <span className="text-[#7a1030]">নিচে মেরুন = হিজরি তারিখ</span>
     <span className="text-red-600">শুক্রবার = সাপ্তাহিক ছুটি</span>
     <span><span className="inline-block w-2 h-2 bg-green-500 rounded-full align-middle"/> শনিবার সাপ্তাহিক পরীক্ষা</span>
   </div>
   <div className="grid lg:grid-cols-2 gap-3 p-3 pt-1">
     {table("প্রাতিষ্ঠানিক ও সরকারি ছুটির তালিকা",holidays,"bg-red-700")}
     {table("পরীক্ষা ও কার্যক্রমের সময়সূচি",exams,"bg-green-700")}
   </div>
   <p className="text-center text-xs text-gray-600 pb-3 px-3">ইসলামি দিবসের তারিখ চাঁদ দেখার উপর নির্ভরশীল। কর্তৃপক্ষের সিদ্ধান্তে ছুটি/পরীক্ষার তারিখ পরিবর্তন হতে পারে।</p>
  </div>
 </div>;
}
