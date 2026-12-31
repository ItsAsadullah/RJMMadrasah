export type CalEvent={id?:string;year:number;title:string;category:string;start_date:string;end_date:string;description?:string;branch?:string};
export const CATEGORIES=["ছুটি","সরকারি ছুটি","মাসিক ছুটি","পরীক্ষা","কার্যক্রম"] as const;
const e=(title:string,category:string,s:string,en?:string,description=""):CalEvent=>({year:2027,title,category,start_date:s,end_date:en||s,description});
export const SEED_2027:CalEvent[]=[
 e("অনাবাসিক সাপ্তাহিক ছুটি","ছুটি","2027-01-01","2027-12-31","প্রতি শুক্রবার ১ দিন"),
 e("সাপ্তাহিক পরীক্ষা","পরীক্ষা","2027-01-02","2027-12-31","প্রতি শনিবার"),
 e("মাসিক ছুটি","মাসিক ছুটি","2027-01-28","2027-01-29"),
 e("মাসিক ছুটি","মাসিক ছুটি","2027-07-29","2027-07-30"),
 e("মাসিক ছুটি","মাসিক ছুটি","2027-08-26","2027-08-27"),
 e("মাসিক ছুটি","মাসিক ছুটি","2027-09-30","2027-10-01"),
 e("মাসিক ছুটি","মাসিক ছুটি","2027-10-28","2027-10-29"),
 e("শবে বরাত (সম্ভাব্য)","সরকারি ছুটি","2027-01-24"),
 e("শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস","সরকারি ছুটি","2027-02-21"),
 e("ঈদুল ফিতরের ছুটি","সরকারি ছুটি","2027-03-07","2027-03-17"),
 e("স্বাধীনতা ও জাতীয় দিবস","সরকারি ছুটি","2027-03-26"),
 e("শ্রমিক দিবস","সরকারি ছুটি","2027-05-01"),
 e("ঈদুল আজহার ছুটি","সরকারি ছুটি","2027-05-14","2027-05-24"),
 e("আশুরা","সরকারি ছুটি","2027-06-16"),
 e("জুলাই গণঅভ্যুত্থান দিবস","সরকারি ছুটি","2027-08-05"),
 e("ঈদে মিলাদুন্নবী (সা.)","সরকারি ছুটি","2027-08-15"),
 e("বার্ষিক ছুটি","ছুটি","2027-12-16","2027-12-22"),
 e("১ম মডেল টেস্ট","পরীক্ষা","2027-02-28","2027-03-05"),
 e("১ম সাময়িক পরীক্ষা","পরীক্ষা","2027-04-02","2027-04-14"),
 e("২য় মডেল টেস্ট","পরীক্ষা","2027-07-11","2027-07-28"),
 e("২য় সাময়িক পরীক্ষা","পরীক্ষা","2027-08-16","2027-08-25"),
 e("৩য় মডেল টেস্ট","পরীক্ষা","2027-10-20","2027-10-27"),
 e("বার্ষিক পরীক্ষা","পরীক্ষা","2027-12-04","2027-12-16"),
];
export function fmtDate(iso:string,cal:"gregory"|"beng"|"islamic"){
 const d=new Date(iso+"T12:00:00+06:00");
 if(cal==="beng"){const b=toBengali(d);return `${BN_DIGITS(b.day)} ${b.monthName} ${BN_DIGITS(b.year)}`;}
 try{return new Intl.DateTimeFormat(`bn-BD-u-ca-${cal}`,{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Dhaka"}).format(d).replace(/ যুগ$/,"");}catch{return iso;}
}

export const BN_DIGITS=(n:number|string)=>String(n).replace(/\d/g,d=>"০১২৩৪৫৬৭৮৯"[+d]);
export const BENG_MONTHS=["বৈশাখ","জ্যৈষ্ঠ","আষাঢ়","শ্রাবণ","ভাদ্র","আশ্বিন","কার্তিক","অগ্রহায়ণ","পৌষ","মাঘ","ফাল্গুন","চৈত্র"];
const BENG_LENS=[31,31,31,31,31,30,30,30,30,30,30,30]; // Falgun 30, 31 in leap year
const isLeap=(y:number)=>(y%4===0&&y%100!==0)||y%400===0;
/** Bangladesh revised Bengali calendar: 1 Boishakh = 14 April. */
export function toBengali(date:Date){let y=date.getFullYear();const start=new Date(y,3,14);let by:number,base:Date;
 if(date>=start){by=y-593;base=start;}else{by=y-594;base=new Date(y-1,3,14);}
 let diff=Math.floor((Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())-Date.UTC(base.getFullYear(),base.getMonth(),base.getDate()))/86400000);
 const lens=[...BENG_LENS];const falgunYear=by+594;if(isLeap(falgunYear))lens[10]=31;
 let m=0;while(diff>=lens[m]){diff-=lens[m];m++;}
 return{day:diff+1,month:m,monthName:BENG_MONTHS[m],year:by};}
export function hijriParts(date:Date){try{const p=new Intl.DateTimeFormat("bn-BD-u-ca-islamic",{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Dhaka"}).formatToParts(date);
 const g=(t:string)=>p.find(x=>x.type===t)?.value||"";return{day:g("day"),month:g("month"),year:g("year").replace(/[^\d০-৯]/g,"")};}catch{return{day:"",month:"",year:""};}}
