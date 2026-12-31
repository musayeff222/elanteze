import {foldAz} from "../lib/text";
import {prisma} from "../lib/prisma";
import {publicListing} from "./visibility";

// One insertion, deletion, substitution or adjacent transposition.
function close(a:string,b:string){
 if(Math.abs(a.length-b.length)>1)return false;
 if(a.length>b.length)return close(b,a);
 let k=0;
 while(k<a.length&&a[k]===b[k])k++;
 if(a.length!==b.length)return a.slice(k)===b.slice(k+1);
 return a.slice(k+1)===b.slice(k+1)||
  (a[k]===b[k+1]&&a[k+1]===b[k]&&a.slice(k+2)===b.slice(k+2));
}
export async function correction(query:string){
 const words=query.trim().split(/\s+/);
 if(words.length>6||!words.some(w=>w.length>=4))return;
 const rows=await prisma.listing.findMany({where:publicListing(),select:{brand:true,title:true},orderBy:{createdAt:"desc"},take:350});
 const counts=new Map<string,{word:string,n:number}>();
 for(const row of rows)for(const word of (row.title+" "+(row.brand||"")).match(/\p{L}{4,30}/gu)||[]){
  const key=foldAz(word);
  counts.set(key,{word,n:(counts.get(key)?.n||0)+1});
 }
 const choices=[...counts].sort((a,b)=>b[1].n-a[1].n);
 for(let i=0;i<words.length;i++){
  const q=foldAz(words[i]);
  if(!/^\p{L}{4,30}$/u.test(q)||counts.has(q))continue;
  const match=choices.find(([k])=>close(q,k));
  if(match){words[i]=match[1].word;return words.join(" ")}
 }
}
