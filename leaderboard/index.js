const headers={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}
export default {
 async fetch(req,{DB}){
   const send=(data,status=200)=>Response.json(data,{headers,status})
   if(new URL(req.url).pathname!='/scores'||req.method!=='POST')return send({game:'Gobro',message:'Откройте рейтинг в кликере Gobro.'})
   if(!req.headers.get('content-type')?.startsWith('text/plain')||Number(req.headers.get('content-length')??Infinity)>512)return send({},400)
   const {name,token,score,week,leave}=await req.json().catch(()=>null)||{}
   const now=Date.now()
   if(typeof name!=='string'||!/^[а-яёa-z0-9_-]{2,18}$/iu.test(name)||typeof token!=='string'||!/^[-a-f0-9]{36}$/.test(token)||!Number.isSafeInteger(score)||score<0||week!==Math.floor((now+259200000)/604800000))return send({},400)
   const nick=name.toLowerCase()
   const owner=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('')
   const sql=(q,...args)=>DB.prepare(q).bind(...args)
   if(leave){
     await sql('DELETE FROM scores WHERE week=? AND owner=?',week,owner).run()
     return send({})
   }
   const [, ,me,top]=await DB.batch([
     sql('DELETE FROM scores WHERE week < ?',week),
     sql('INSERT OR IGNORE INTO scores VALUES(?,?,?,?,?,?)',week,nick,name,owner,score,now),
     sql('UPDATE scores SET score=max(score,?),updated=CASE WHEN score<? THEN ? ELSE updated END WHERE week=? AND nick=? AND owner=? RETURNING score',score,score,now,week,nick,owner),
     sql('SELECT name,score FROM scores WHERE week=? ORDER BY score DESC, updated LIMIT 100',week)
   ])
   if(!me.results.length)return send({},409)
   return send({rows:top.results,score:me.results[0].score})
 }
}
