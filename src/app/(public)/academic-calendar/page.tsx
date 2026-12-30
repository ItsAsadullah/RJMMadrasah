"use client";
import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabase/client";
import {SEED_2027,fmtDate,CalEvent} from "@/lib/academicCalendar";
export default function Page(){
 const [year,setYear]=useState(2027);const [events,setEvents]=useState<CalEvent[]>(SEED_2027);const [cat,setCat]=useState("সব");
 useEffect(()=>{(async()=>{const {data}=await supabase.from("academic_calendar_events").select("*").eq("year",year).order("start_date");setEvents(data&&data.length?data:(year===2027?SEED_2027:[]));})();},[year]);
 const list=events.filter(e=>cat==="সব"||e.category===cat);
 return <div className="max-w-5xl mx-auto p-4 md:p-8"><h1 className="text-2xl md:text-3xl font-bold mb-2">একাডেমিক ক্যালেন্ডার {year}</h1>
 <p className="text-gray-600 mb-4">সকল ছুটি, পরীক্ষা ও কার্যক্রম — খ্রীষ্টাব্দ, বাংলা ও হিজরি তারিখসহ।</p>
 <div className="flex gap-2 flex-wrap mb-4"><input type="number" value={year} onChange={e=>setYear(Number(e.target.value))} className="border rounded px-3 py-2 w-28"/>
 {["সব","ছুটি","সরকারি ছুটি","মাসিক ছুটি","পরীক্ষা","কার্যক্রম"].map(c=><button key={c} onClick={()=>setCat(c)} className={`px-3 py-2 rounded border ${cat===c?"bg-green-700 text-white":"bg-white"}`}>{c}</button>)}</div>
 <div className="space-y-3">{list.map((e,i)=><div key={e.id||i} className="bg-white border rounded-xl p-4 shadow-sm"><div className="flex justify-between flex-wrap gap-2"><h2 className="font-bold">{e.title}</h2><span className="text-xs bg-green-100 text-green-800 px-2 py-1 rounded">{e.category}</span></div>
 {e.description&&<p className="text-sm text-gray-600">{e.description}</p>}
 <div className="grid md:grid-cols-3 gap-2 text-sm mt-2"><p>খ্রীষ্টাব্দ: {fmtDate(e.start_date,"gregory")}{e.end_date!==e.start_date?` — ${fmtDate(e.end_date,"gregory")}`:""}</p><p>বাংলা: {fmtDate(e.start_date,"beng")}</p><p>হিজরি: {fmtDate(e.start_date,"islamic")}</p></div></div>)}
 {!list.length&&<p>এই বছরের ক্যালেন্ডার এখনো তৈরি হয়নি।</p>}</div></div>;
}
