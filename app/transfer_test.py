"""Synthetic interchange probe, never opens a browser profile."""
import csv, io, json, sqlite3, tempfile
from pathlib import Path
from urllib.parse import urlsplit

fields=['kind','path','title','url']
book=['book',['Читать','Техника'],'Пример, "тест" ✨','https://example.org/a']
rows=[['folder',[],'Читать',''],['folder',['Читать'],'Техника',''],book,book,['read',[],'Позже',book[-1]]]

def encode(kind,rows):
    if kind=='json':
        return json.dumps(rows,ensure_ascii=False).encode()
    out=io.StringIO(newline='')
    writer=csv.writer(out)
    writer.writerow(fields)
    for k,path,title,url in rows:
        writer.writerow([k,json.dumps(path,ensure_ascii=False),title,url])
    return out.getvalue().encode()

def decode(kind,raw):
    text=raw.decode('utf-8-sig')
    if kind=='json': result=json.loads(text)
    else:
        reader=csv.reader(io.StringIO(text,newline=''),strict=True)
        if next(reader,None)!=fields: raise ValueError()
        result=[[k,json.loads(path),title,url] for k,path,title,url in reader]
    folders={()}
    if not isinstance(result,list):raise ValueError()
    for k,path,title,url in result:
        if not isinstance(path,list) or len(path)>32 or tuple(path) not in folders or not isinstance(title,str) or not title.strip():raise ValueError()
        if k=='folder':
            key=(*path,title)
            if url or key in folders:raise ValueError()
            folders.add(key)
        elif k in ('read','book'):
            parsed=urlsplit(url)
            if parsed.scheme not in ('http','https') or not parsed.hostname or parsed.username is not None or parsed.hostname in ('tauri.localhost','ipc.localhost','asset.localhost'):raise ValueError()
        else:raise ValueError()
    return result

with tempfile.TemporaryDirectory() as tmp:
    db=sqlite3.connect(Path(tmp)/'copy.db')
    db.execute('create table items(payload text)')
    db.execute("insert into items values('old')")
    db.commit()
    backup=sqlite3.connect(Path(tmp)/'before.db')
    db.backup(backup)
    for kind in ['json','csv']:
        data=encode(kind,rows)
        assert decode(kind,b'\xef\xbb\xbf'+data)==rows
        for bad in [b'\xff',data[:14],encode(kind,[['book',[],'x','javascript:x']]),encode(kind,[book]),encode(kind,[rows[0],rows[0]])]:
            try:decode(kind,bad)
            except ValueError:pass
            else:raise AssertionError(bad)
        db.execute('delete from items')
        db.executemany('insert into items values(?)',[(json.dumps(row),) for row in decode(kind,data)])
        db.rollback()
        assert db.execute('select * from items').fetchall()==backup.execute('select * from items').fetchall()==[('old',)]
        print('PASS',kind)
    backup.close()
    db.close()
