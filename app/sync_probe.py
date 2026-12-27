"""Offline experiment only. Two independent temporary SQLite databases."""
import sqlite3

def device():
    db = sqlite3.connect('')
    db.execute('CREATE TABLE marks(uid TEXT PRIMARY KEY,title TEXT,url TEXT,parent TEXT,deleted INTEGER)')
    return db

def snapshot(db):
    return {key: fields for key, *fields in db.execute('SELECT uid,title,url,parent,deleted FROM marks')}

def exchange(a, b, base, paired):
    if (a, b) not in paired:
        raise PermissionError
    left, right = snapshot(a), snapshot(b)
    result = {}
    for key in left.keys() | right.keys():
        x, y, old = left.get(key), right.get(key), base.get(key)
        if x == y or y == old:
            result[key] = x
        elif x == old:
            result[key] = y
        elif not old or x[-1] != y[-1]:
            return key
        else:
            row = []
            for u, v, prev in zip(x, y, old):
                if u != v and prev not in (u, v):
                    return key
                row.append(v if u == prev else u)
            result[key] = row
    for db in (a, b):
        with db:
            db.executemany('INSERT OR REPLACE INTO marks VALUES(?,?,?,?,?)',
                           ((k, *row) for k, row in result.items()))
    base.update(result)

a, b = device(), device()
base, paired = {}, {(a, b)}
def sync():
    return exchange(a, b, base, paired)

a.execute("CREATE TABLE private_data(secret TEXT)")
a.execute("INSERT INTO private_data VALUES('PRIVATE_SENTINEL')")
a.execute("INSERT INTO marks VALUES('folder','Docs',NULL,NULL,0)")
a.execute("INSERT INTO marks VALUES('one','Project','https://a.test','folder',0)")
a.commit()
assert sync() is None and snapshot(b) == snapshot(a)
assert 'PRIVATE_SENTINEL' not in ''.join(b.iterdump())
a.execute("UPDATE marks SET url='https://b.test' WHERE uid='one'")
b.execute("UPDATE marks SET title='New' WHERE uid='one'")
b.execute("INSERT INTO marks VALUES('two','Another','https://b.test',NULL,0)")
assert sync() is None and sync() is None
assert len(base) == 3 and snapshot(a)['one'] == ['New','https://b.test','folder',0]
for change in ("url='https://d.test'", "deleted=1"):
    a.execute("UPDATE marks SET url='https://c.test' WHERE uid='one'")
    b.execute("UPDATE marks SET "+change+" WHERE uid='one'")
    before = snapshot(a), snapshot(b)
    assert sync() == 'one' and before == (snapshot(a), snapshot(b))
    a.rollback()
    b.rollback()
b.execute("UPDATE marks SET deleted=1 WHERE uid='one'")
assert sync() is None and sync() is None and snapshot(a)['one'][-1]
a.execute("UPDATE marks SET deleted=0 WHERE uid='one'")
assert sync() is None and not snapshot(b)['one'][-1]
paired.clear()
a.execute("UPDATE marks SET title='Offline' WHERE uid='one'")
a.commit()
try:
    sync()
    raise AssertionError
except PermissionError:
    assert snapshot(b) == base
replacement = device()
paired.add((a, replacement))
b = replacement
base = {}
b.execute("CREATE TRIGGER fail BEFORE INSERT ON marks BEGIN SELECT RAISE(ABORT,'error'); END")
try:
    sync()
    raise AssertionError
except sqlite3.IntegrityError:
    assert not snapshot(b) and not base and snapshot(a)['one'][0] == 'Offline'
b.execute('DROP TRIGGER fail')
assert sync() is None and snapshot(b) == snapshot(a)
print('Offline bookmark scenarios passed')
