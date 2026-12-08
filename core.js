(function(root){
'use strict';
const APP='awake-together', SCHEMA=1;
const DEFAULT={date:'2026-12-08',days:2,duration:60,relax:0,people:[{name:'上海的我',zone:'Asia/Shanghai',start:'19:00',end:'23:00'},{name:'纽约的朋友',zone:'America/New_York',start:'07:00',end:'11:00'},{name:'伦敦的伙伴',zone:'Europe/London',start:'12:00',end:'18:00'}]};
const clone=x=>JSON.parse(JSON.stringify(x));
function nameOK(s){return typeof s==='string'&&s.trim().length>=1&&[...s.trim()].length<=24&&!/[\x00-\x1f\x7f<>]/.test(s);}
function minute(s){if(typeof s!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))throw Error('时间须为 HH:MM');return +s.slice(0,2)*60 + +s.slice(3);}
function validate(x){
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('方案必须为对象');
 if(typeof x.date!=='string'||!/^20(2\d|3[0-5])-\d\d-\d\d$/.test(x.date)||!Number.isFinite(Date.parse(x.date+'T00:00:00Z'))||new Date(x.date+'T00:00:00Z').toISOString().slice(0,10)!==x.date)throw Error('日期须为2020–2035年的真实日期');
 for(const [k,lo,hi,step] of [['days',1,7,1],['duration',15,240,15],['relax',0,180,15]])if(!Number.isInteger(x[k])||x[k]<lo||x[k]>hi||x[k]%step)throw Error(`${k} 超出范围或步长不符`);
 if(!Array.isArray(x.people)||x.people.length<2||x.people.length>6)throw Error('请填写2–6位参与人');
 const names=new Set();const people=x.people.map((p,i)=>{if(!p||!nameOK(p.name))throw Error(`第${i+1}位姓名须1–24字，不能含控制字符或尖括号`);const name=p.name.trim();if(names.has(name))throw Error('参与人姓名不能重复');names.add(name);
 if(typeof p.zone!=='string'||p.zone.length>80)throw Error('时区无效');try{new Intl.DateTimeFormat('en',{timeZone:p.zone}).format(0);}catch{throw Error(`第${i+1}位IANA时区无效`);}
 const a=minute(p.start),b=minute(p.end);if(a===b||a%15||b%15)throw Error('可用起止须不同且为15分钟刻度');return {name,zone:p.zone,start:p.start,end:p.end};});
 return {date:x.date,days:x.days,duration:x.duration,relax:x.relax,people};
}
const fmts=new Map();
function localAt(ms,zone){let f=fmts.get(zone);if(!f){f=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});fmts.set(zone,f);}const o={};for(const p of f.formatToParts(ms))o[p.type]=p.value;return {date:`${o.year}-${o.month}-${o.day}`,minute:+o.hour*60 + +o.minute,text:`${o.year}-${o.month}-${o.day} ${o.hour}:${o.minute} ${o.timeZoneName}`};}
function required(m,a,b){const len=(b-a+1440)%1440,d=(m-a+1440)%1440;return d<len?0:Math.min(d-len+1,1440-d);}
function calculate(input){const x=validate(input),base=Date.parse(x.date+'T00:00:00Z'),n=x.days*1440,needs=new Uint16Array(n+x.duration);const bounds=x.people.map(p=>[minute(p.start),minute(p.end)]);
 for(let i=0;i<needs.length;i++)for(let j=0;j<x.people.length;j++){const m=localAt(base+i*60000,x.people[j].zone).minute;needs[i]=Math.max(needs[i],required(m,...bounds[j]));}
 const slots=[],all=[];let min=Infinity,best=null;
 for(let i=0;i<n;i+=15){let r=0;for(let k=0;k<x.duration;k++)r=Math.max(r,needs[i+k]);r=Math.ceil(r/15)*15;const slot={utc:new Date(base+i*60000).toISOString(),required:r};all.push(slot);if(r<min){min=r;best=slot;}if(r<=x.relax)slots.push(slot);}
 const groups=[];for(const s of slots){const last=groups[groups.length-1];if(last&&Date.parse(s.utc)-Date.parse(last.last)===900000){last.last=s.utc;last.count++;}else groups.push({first:s.utc,last:s.utc,count:1});}
 const selected=slots[0]||best;const at=Date.parse(selected.utc);const local=x.people.map(p=>({name:p.name,zone:p.zone,start:localAt(at,p.zone).text,end:localAt(at+x.duration*60000,p.zone).text,window:`${p.start}–${p.end}`}));
 return {input:x,slots,groups,count:slots.length,minimumRelax:min,suggestion:min<=180&&min>x.relax?min:null,selected:selected.utc,selectedFeasible:slots.length>0,local,scanned:all.length};
}
function pack(x){return JSON.stringify({app:APP,schema:SCHEMA,input:validate(x)},null,2);}
function unpack(text){if(typeof text!=='string'||text.length>100000)throw Error('JSON文件过大（上限100KB）');let o;try{o=JSON.parse(text);}catch{throw Error('JSON语法错误');}if(!o||o.app!==APP||o.schema!==SCHEMA)throw Error('不是本应用schema 1方案');return validate(o.input);}
function csvCell(s){s=String(s);if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function csv(r){const rows=[['UTC起点','真实分钟','统一放宽分钟',...r.input.people.map(p=>p.name+'（'+p.zone+'）')]];for(const s of r.slots)rows.push([s.utc,r.input.duration,r.input.relax,...r.input.people.map(p=>localAt(Date.parse(s.utc),p.zone).text+' → '+localAt(Date.parse(s.utc)+r.input.duration*60000,p.zone).text)]);return '\ufeff'+rows.map(a=>a.map(csvCell).join(',')).join('\r\n');}
const mdEscape=s=>String(s).replace(/[\\`*_{}\[\]<>#|]/g,'\\$&').replace(/\r?\n/g,' ');
function markdown(r){return `# 两边都醒着吗\n\nUTC搜索日：${r.input.date}，${r.input.days}天；真实时长${r.input.duration}分钟；统一扩边${r.input.relax}分钟。\n\n共${r.count}个可行起点（15分钟网格），${r.groups.length}组。\n\n`+(r.count?'首个可行':'最小扩边候选（当前不可行）')+`：${r.selected}\n\n`+r.local.map(p=>`- ${mdEscape(p.name)} / ${p.zone}：${p.start} → ${p.end}`).join('\n')+`\n\n网格最小统一扩边：${r.minimumRelax}分钟（建议上限180）。\n\n## 全部可行起点组\n\n`+r.groups.map(g=>`- ${g.first} 至 ${g.last}，每15分钟可开始，共${g.count}个`).join('\n')+'\n\n仅检查每天重复的可用时段；不含周末、节假日或个人日历。时区依赖浏览器Intl规则。\n';}
root.AwakeCore={APP,SCHEMA,DEFAULT,clone,nameOK,minute,validate,localAt,required,calculate,pack,unpack,csvCell,csv,markdown};if(typeof module!=='undefined')module.exports=root.AwakeCore;
})(typeof globalThis!=='undefined'?globalThis:this);
