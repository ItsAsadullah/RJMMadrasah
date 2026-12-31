"use client";
import {useEffect,useMemo,useState} from "react";
import {supabase} from "@/lib/supabase/client";
import {SEED_2027,fmtDate,CalEvent,BN_DIGITS,toBengali,hijriParts} from "@/lib/academicCalendar";

const GREG_MONTHS=["জানুয়ারি","ফেব্রুয়ারি","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টেম্বর","অক্টোবর","নভেম্বর","ডিসেম্বর"];
const WEEK=["শনি","রবি","সোম","মঙ্গল","বুধ","বৃহঃ","শুক্র"]; // Sat..Fri
const iso=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const isHoliday=(c:string)=>c.includes("ছুটি");
const isExam=(c:string)=>c==="পরীক্ষা";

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
   return{beng:`${b1.monthName}${b1.month!==b2.month?"–"+b2.monthName:""} ${BN_DIGITS(b2.year)}`,
          hijri:`${h1.month}${h1.month!==h2.month?"–"+h2.month:""} ${BN_DIGITS(h2.year)}`};};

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
  <style>{`@font-face{font-family:'Kalpurush';src:url('/api/font') format('truetype');font-display:swap}.poster,.poster *{font-family:'Kalpurush',sans-serif!important}@media print{@page{size:A3 landscape;margin:6mm}nav,footer{display:none!important}.no-print{display:none!important}body{background:#fff!important}.poster{box-shadow:none!important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`}</style>
  <div className="no-print max-w-[1400px] mx-auto flex flex-wrap items-center gap-2 mb-3">
    <label className="font-semibold">সাল:</label>
    <input type="number" value={year} onChange={e=>setYear(Number(e.target.value)||2027)} className="border rounded px-3 py-1.5 w-28 bg-white"/>
    <button onClick={()=>window.print()} className="bg-green-700 text-white px-4 py-1.5 rounded font-semibold">🖨️ প্রিন্ট / PDF (A3)</button>
    <span className="text-sm text-gray-600">ছুটি লাল, পরীক্ষা সবুজ, শুক্রবার সাপ্তাহিক ছুটি, শনিবার সাপ্তাহিক পরীক্ষা।</span>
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

   {/* 12 months */}
   <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 p-3">
   {GREG_MONTHS.map((gm,m)=>{const names=monthNames(m);
     const first=new Date(year,m,1),days=new Date(year,m+1,0).getDate();
     const lead=(first.getDay()+1)%7; // Sat=0
     const cells:(Date|null)[]=[...Array(lead).fill(null),...Array.from({length:days},(_,i)=>new Date(year,m,i+1))];
     while(cells.length%7)cells.push(null);
     return <div key={m} className="border-2 border-blue-900 rounded overflow-hidden bg-white">
      <div className="grid grid-cols-3 text-center text-[11px] md:text-xs font-bold">
        <span className="bg-sky-100 text-blue-900 py-1 px-0.5">{names.beng}</span>
        <span className="bg-green-600 text-white py-1 text-sm md:text-base">{gm}–{BN_DIGITS(year)}</span>
        <span className="bg-sky-100 text-blue-900 py-1 px-0.5">{names.hijri}</span>
      </div>
      <div className="grid grid-cols-7 text-center text-xs font-bold bg-gray-100 border-y">
        {WEEK.map((w,i)=><span key={w} className={`py-0.5 ${i===0||i===6?"text-red-600":""}`}>{w}</span>)}
      </div>
      <div className="grid grid-cols-7">
      {cells.map((d,i)=>{if(!d)return <div key={i} className="border border-gray-200 min-h-[52px] bg-gray-50"/>;
        const k=iso(d),evs=byDate.get(k)||[],hol=evs.some(e=>isHoliday(e.category)),ex=evs.some(e=>isExam(e.category)),act=evs.length&&!hol&&!ex;
        const fri=d.getDay()===5,sat=d.getDay()===6,b=toBengali(d),h=hijriParts(d);
        const bg=hol?"bg-red-50":ex?"bg-green-50":act?"bg-amber-50":"";
        const circle=hol?"bg-red-600 text-white rounded-full":ex?"bg-green-600 text-white rounded-full":act?"bg-amber-400 rounded-full":"";
        return <div key={i} title={evs.map(e=>e.title).join(", ")} className={`border border-gray-300 min-h-[56px] px-0.5 py-1 text-center relative ${bg} ${k===todayIso?"ring-2 ring-inset ring-blue-600":""}`}>
          <div className={`mx-auto w-8 h-8 md:w-9 md:h-9 flex items-center justify-center text-xl md:text-2xl font-extrabold leading-none ${circle} ${!circle&&fri?"text-red-600":""}`}>{BN_DIGITS(d.getDate())}</div>
          <div className="text-[11px] leading-tight font-bold"><span className="text-blue-700">{BN_DIGITS(b.day)}</span>{"  "}<span className="text-green-700">{BN_DIGITS(h.day)}</span></div>
          {sat&&!ex&&<div className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-green-500" title="সাপ্তাহিক পরীক্ষা"/>}
        </div>;})}
      </div>
      <div className="bg-amber-50 border-t text-[11px] px-2 py-1 min-h-[22px]">
        {specific.filter(e=>{const s=new Date(e.start_date+"T12:00:00");return s.getFullYear()===year&&s.getMonth()===m;})
          .map(e=>`${BN_DIGITS(new Date(e.start_date+"T12:00:00").getDate())}${e.end_date!==e.start_date?"–"+BN_DIGITS(new Date(e.end_date+"T12:00:00").getDate()):""} ${gm}: ${e.title}`).join(" • ")}
      </div>
     </div>;})}
   </div>

   {/* Legend + tables */}
   <div className="flex flex-wrap gap-3 justify-center text-sm font-semibold px-3 pb-2">
     <span><span className="inline-block w-4 h-4 bg-red-600 rounded-full align-middle"/> বিশেষ ছুটি</span>
     <span><span className="inline-block w-4 h-4 bg-green-600 rounded-full align-middle"/> পরীক্ষা</span>
     <span><span className="inline-block w-4 h-4 bg-amber-400 rounded-full align-middle"/> কার্যক্রম</span><span className="text-blue-700">নীল = বাংলা তারিখ</span><span className="text-green-700">সবুজ = হিজরি তারিখ</span>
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
