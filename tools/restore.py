# Turn a Chipi backup (the JSON from the admin page or the daily encrypted backup, after opening it) into SQL for D1.
#   1. If it is the encrypted daily file:  openssl enc -d -aes-256-cbc -pbkdf2 -in backup.json.enc -out backup.json
#   2. python3 tools/restore.py backup.json > restore.sql
#   3. npx wrangler d1 execute live-prices-db --remote --file restore.sql
# Rows are written with INSERT OR REPLACE, so running it twice is safe. Tables are created if missing.
# Best into a new, empty D1 database (then point the worker's database_id at it). Tested in tests/attack.mjs (restore drill).
import json, os, re, sys

# Round 17: every other table's exact schema is read from the worker itself, so a restore always matches the live code.
def worker_schemas():
    w = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'worker', 'worker.js'), encoding='utf-8').read()
    out = {}
    for m in re.finditer(r"CREATE TABLE IF NOT EXISTS (\w+) \(", w):
        depth = 0
        for j in range(m.end() - 1, len(w)):
            if w[j] == '(': depth += 1
            elif w[j] == ')':
                depth -= 1
                if depth == 0: out.setdefault(m.group(1), w[m.start():j + 1].replace("\\'", "'").replace('\\"', '"')); break
    return out

SCHEMA = {
    'subs': 'CREATE TABLE IF NOT EXISTS subs (tok TEXT PRIMARY KEY, device TEXT NOT NULL, plan TEXT NOT NULL, yearly INTEGER NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL, test INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL, moves INTEGER NOT NULL DEFAULT 0, raw TEXT)',
    'flags': 'CREATE TABLE IF NOT EXISTS flags (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
    'usage_months': 'CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, who TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, who))',
    'devices': 'CREATE TABLE IF NOT EXISTS devices (device TEXT PRIMARY KEY, first TEXT NOT NULL)',
    'watches': 'CREATE TABLE IF NOT EXISTS watches (id TEXT PRIMARY KEY, device TEXT NOT NULL, pk TEXT NOT NULL, q TEXT, he TEXT, name TEXT, base REAL, best REAL, best_store TEXT, best_url TEXT, stock_back INTEGER DEFAULT 0, urls TEXT NOT NULL, t INTEGER NOT NULL, checked INTEGER)',
    'feedback': 'CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, stars INTEGER, lang TEXT, created_at TEXT NOT NULL)',
    'prices': 'CREATE TABLE IF NOT EXISTS prices (pk TEXT NOT NULL, host TEXT NOT NULL, price REAL NOT NULL, stock TEXT, t INTEGER NOT NULL)',
}
TABLE = {'usage_months': 'usage'}


def lit(v):
    if v is None: return 'NULL'
    if isinstance(v, bool): return '1' if v else '0'
    if isinstance(v, (int, float)): return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def main(path):
    global WS
    WS = worker_schemas()
    d = json.load(open(path, encoding='utf-8'))
    out = ['-- Chipi restore from backup taken at ' + str(d.get('at'))]
    for name, rows in (d.get('tables') or {}).items():
        if not rows: continue
        if name in SCHEMA: out.append(SCHEMA[name] + ';')
        elif name in WS:
            # columns the worker adds later (ALTER TABLE) go into the CREATE itself, so the rows fit and running twice stays safe
            body = WS[name][WS[name].index('(') + 1:]
            have = set(re.findall(r'(?:^|,)\s*(\w+)\s', body))
            extra = [c for c in dict.fromkeys(k for r in rows for k in r) if c not in have]
            out.append(WS[name][:-1] + ''.join(', ' + c for c in extra) + ');')
        else:
            out.append('-- unknown table ' + name + ', skipped'); continue
        t = TABLE.get(name, name)
        for r in rows:
            cols = list(r.keys())
            vals = ', '.join(lit(r[c]) for c in cols)
            sch = SCHEMA.get(name) or WS.get(name, '')
            if 'PRIMARY KEY' not in sch and 'UNIQUE' not in sch:  # no key in this table (prices, audit): add a row only if the same one is not there yet
                cond = ' AND '.join(f"{c} = {lit(r[c])}" if r[c] is not None else f"{c} IS NULL" for c in cols)
                out.append(f"INSERT INTO {t} ({', '.join(cols)}) SELECT {vals} WHERE NOT EXISTS (SELECT 1 FROM {t} WHERE {cond});")
            else:
                out.append(f"INSERT OR REPLACE INTO {t} ({', '.join(cols)}) VALUES ({vals});")
    print('\n'.join(out))


if __name__ == '__main__':
    main(sys.argv[1])
