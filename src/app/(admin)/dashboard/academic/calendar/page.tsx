"use client";
import {useEffect,useState} from "react";
import {supabase} from "@/lib/supabase/client";
import {SEED_2027,fmtDate,CalEvent,CATEGORIES} from "@/lib/academicCalendar";
export default function Page(){
 const [year,setYear]=useState(2027);const [events,setEvents]=useState<CalEvent[]>([]);const [msg,setMsg]=useState("");
 const [form,setForm]=useState<CalEvent>({year:2027,title:"",category:"ছুটি",start_date:"",end_date:"",description:"",branch:""});
 const load=async()=>{const {data,error}=await supabase.from("academic_calendar_events").select("*").eq("year",year).order("start_date");if(error)setMsg("টেবিল এখনো তৈরি হয়নি — migration চালান। পাবলিক পেজে ২০২৭-এর ডিফল্ট তালিকা দেখাচ্ছে।");setEvents(data||[]);};
 useEffect(()=>{load();},[year]);
 const save=async()=>{const payload={...form,year,end_date:form.end_date||form.start_date};const {error}=form.id?await supabase.from("academic_calendar_events").update(payload).eq("id",form.id):await supabase.from("academic_calendar_events").insert(payload);setMsg(error?error.message:"সেভ হয়েছে");load();};
 const del=async(id?:string)=>{if(!id||!confirm("মুছবেন?"))return;await supabase.from("academic_calendar_events").delete().eq("id",id);load();};
 const seed=async()=>{const rows=(year===2027?SEED_2027:events).map(({id,...r})=>({...r,year}));const {error}=await supabase.from("academic_calendar_events").insert(rows);setMsg(error?error.message:"তালিকা যোগ হয়েছে");load();};
 const copyPrev=async()=>{const {data}=await supabase.from("academic_calendar_events").select("*").eq("year",year-1);if(!data?.length){setMsg("আগের বছরের ডেটা নেই");return;}const rows=data.map(({id,start_date,end_date,...r}:any)=>({...r,year,start_date:start_date.replace(String(year-1),String(year)),end_date:end_date.replace(String(year-1),String(year))}));const {error}=await supabase.from("academic_calendar_events").insert(rows);setMsg(error?error.message:"আগের বছর কপি হয়েছে");load();};
 return <div className="p-4 md:p-6 space-y-4"><h1 className="text-2xl font-bold">একাডেমিক ক্যালেন্ডার ব্যবস্থাপনা</h1>
 <div className="flex gap-2 flex-wrap"><input type="number" value={year} onChange={e=>setYear(Number(e.target.value))} className="border rounded px-3 py-2 w-28"/>
 <button onClick={seed} className="bg-green-700 text-white px-4 py-2 rounded">২০২৭-এর তালিকা বসান</button>
 <button onClick={copyPrev} className="bg-blue-700 text-white px-4 py-2 rounded">আগের বছর কপি করে নতুন বছর</button></div>
 {msg&&<p className="bg-yellow-50 border p-3 rounded">{msg}</p>}
 <div className="bg-white border rounded-xl p-4 grid md:grid-cols-3 gap-3">
 <input placeholder="শিরোনাম" value={form.title} onChange={e=>setForm({...form,title:e.target.value})} className="border rounded px-3 py-2"/>
 <select value={form.category} onChange={e=>setForm({...form,category:e.target.value})} className="border rounded px-3 py-2">{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select>
 <input placeholder="শাখা (ঐচ্ছিক)" value={form.branch||""} onChange={e=>setForm({...form,branch:e.target.value})} className="border rounded px-3 py-2"/>
 <label>শুরু<input type="date" value={form.start_date} onChange={e=>setForm({...form,start_date:e.target.value})} className="border rounded px-3 py-2 w-full"/></label>
 <label>শেষ<input type="date" value={form.end_date} onChange={e=>setForm({...form,end_date:e.target.value})} className="border rounded px-3 py-2 w-full"/></label>
 <input placeholder="বিবরণ" value={form.description||""} onChange={e=>setForm({...form,description:e.target.value})} className="border rounded px-3 py-2"/>
 <button onClick={save} className="bg-purple-700 text-white px-4 py-2 rounded">সেভ করুন</button></div>
 <div className="space-y-2">{events.map(e=><div key={e.id} className="bg-white border rounded p-3 flex justify-between flex-wrap gap-2"><div><b>{e.title}</b> <span className="text-xs">{e.category}</span><p className="text-sm">{fmtDate(e.start_date,"gregory")} | বাংলা: {fmtDate(e.start_date,"beng")} | হিজরি: {fmtDate(e.start_date,"islamic")}</p></div>
 <div className="flex gap-2"><button onClick={()=>setForm(e)} className="border px-3 py-1 rounded">এডিট</button><button onClick={()=>del(e.id)} className="border px-3 py-1 rounded text-red-600">মুছুন</button></div></div>)}</div></div>;
}
