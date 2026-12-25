"""Firestore 規則與越權攻擊測試。只連本機模擬器，不會碰到正式資料。
先啟動模擬器（見 README），再執行：python3 tests/rules_test.py"""
import base64, json, pathlib, random, string, sys, time, urllib.error, urllib.request

HOST = 'http://127.0.0.1:8085'
PROJ = 'zvon-test'
ROOT = f'projects/{PROJ}/databases/(default)/documents'
NOW = object()                      # 伺服器時間
passed, failed = 0, []


def http(method, path, body=None, auth=None):
    req = urllib.request.Request(HOST + path, method=method, data=None if body is None else json.dumps(body).encode())
    req.add_header('Content-Type', 'application/json')
    if auth: req.add_header('Authorization', 'Bearer ' + auth)
    try:
        with urllib.request.urlopen(req, timeout=20) as r: return r.status, r.read().decode()
    except urllib.error.HTTPError as e: return e.code, e.read().decode()


def token(uid, google=None, provider=None):
    ids = {'email': [uid + '@b.co'], **({'google.com': [google]} if google else {})}
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    t = int(time.time())
    return b({'alg': 'none', 'typ': 'JWT'}) + '.' + b({'sub': uid, 'user_id': uid, 'aud': PROJ, 'iat': t, 'exp': t + 3600,
        'iss': 'https://securetoken.google.com/' + PROJ, 'firebase': {'sign_in_provider': provider or ('google.com' if google else 'password'), 'identities': ids}}) + '.'


def enc(v):
    if v is None: return {'nullValue': None}
    if isinstance(v, bool): return {'booleanValue': v}
    if isinstance(v, int): return {'integerValue': str(v)}
    if isinstance(v, float): return {'doubleValue': v}
    if isinstance(v, str): return {'stringValue': v}
    if isinstance(v, list): return {'arrayValue': {'values': [enc(x) for x in v]}}
    return {'mapValue': {'fields': {k: enc(x) for k, x in v.items()}}}


def w(path, data, merge=False):
    plain = {k: v for k, v in data.items() if v is not NOW}
    out = {'update': {'name': f'{ROOT}/{path}', 'fields': {k: enc(v) for k, v in plain.items()}}}
    if merge: out['updateMask'] = {'fieldPaths': list(plain)}
    t = [{'fieldPath': k, 'setToServerValue': 'REQUEST_TIME'} for k, v in data.items() if v is NOW]
    if t: out['updateTransforms'] = t
    return out


def commit(writes, auth=None): return http('POST', f'/v1/{ROOT}:commit', {'writes': writes}, auth)
def read(path, auth=None): return http('GET', f'/v1/{ROOT}/{path}', None, auth)
def listing(coll, auth=None): return http('GET', f'/v1/{ROOT}/{coll}?pageSize=5', None, auth)
def rid(): return ''.join(random.choices(string.ascii_letters + string.digits, k=20))


def check(name, res, allow):
    global passed
    code, body = res
    if (code == 200) == allow and (code in (200, 403)): passed += 1; print('  OK  ', name)
    else: failed.append(name); print('  FAIL', name, code, body.replace('\n', ' ')[:260])


def reset(counter=None):
    http('DELETE', f'/emulator/v1/{ROOT}')
    ws = [w('config/site', {'freeShippingThreshold': 1000, 'shippingFees': {'711': 60, 'family': 60}}), w('admins/boss', {'name': 'b', 'google': 'g-boss'}), w('admins/oldboss', {'name': '沒有 google 欄位'})]
    for i in range(12):
        ws.append(w(f'products/p{i}', {'name': f'商品{i}', 'price': 100 + i, 'stock': 5, 'options': ['金', '銀'], 'active': True}))
    ws += [w('products/nolimit', {'name': '接單', 'price': 50, 'stock': None, 'options': [], 'active': True}),
           w('products/one', {'name': '單件', 'price': 300, 'stock': 1, 'options': [], 'active': True}),
           w('products/off', {'name': '下架', 'price': 300, 'stock': None, 'options': [], 'active': False}),
           w('products/bare', {'name': '舊資料', 'price': 80})]
    if counter: ws.append(w('counters/orders', {'value': counter}))
    code, body = commit(ws, 'owner'); assert code == 200, body


def order(items, no, **over):
    sub = sum(i['price'] * i['qty'] for i in items); fee = 0 if sub >= 1000 else 60
    o = {'userId': None, 'customer': {'name': '王小明', 'phone': '0912345678', 'email': 'a@b.co'},
         'shipping': {'method': '711', 'storeName': '信義門市', 'storeId': '123456'}, 'payment': 'bank', 'items': items,
         'subtotal': sub, 'shippingFee': fee, 'total': sub + fee, 'note': '', 'status': 'pending', 'no': no, 'createdAt': NOW, 'updatedAt': NOW}
    o.update(over); return o
def it(i, qty=1, **over): return {'id': f'p{i}', 'name': f'商品{i}', 'price': 100 + i, 'qty': qty, 'option': '金', **over}
def one(qty=1): return {'id': 'one', 'name': '單件', 'price': 300, 'qty': qty, 'option': ''}
def place(o, id=None, auth=None):
    id = id or rid(); ws = [w('counters/orders', {'value': o['no']}), w('counters/last', {'orderId': id, 'no': o['no'], 'at': NOW})]
    return id, commit(ws + [w(f'orders/{id}', o)], auth)
REPORT = {'last5': '12345', 'paidAt': '2026-12-25T20:00', 'amount': 160, 'msg': '', 'at': '2026-12-25T12:00:00.000Z', 'proofUrl': ''}
def report(id, auth=None, **over): return commit([w(f'orders/{id}', {'payReport': {**REPORT, **over}, 'status': 'reported', 'updatedAt': NOW}, True)], auth)


def load(text):
    code, body = http('PUT', f'/emulator/v1/projects/{PROJ}:securityRules', {'rules': {'files': [{'name': 'firestore.rules', 'content': text}]}})
    if code != 200: sys.exit(f'規則無法載入：{code} {body[:400]}')


rules = (pathlib.Path(__file__).resolve().parent.parent / 'firestore.rules').read_text(encoding='utf-8')
load(rules)
user, boss, other = token('u1'), token('boss', 'g-boss'), token('u2')
P = place

print('\nBH1 商品種類數')
for n in range(1, 11):
    reset(2000); _, r = P(order([it(i) for i in range(n)], 2001), auth=user)
    check(f'會員下單 {n} 種（庫存＋款式）', r, n <= 6)

for kind, stock in [('有庫存', 5), ('不限量', None)]:
    reset(2000); commit([w(f'products/p{i}', {'name': f'商品{i}', 'price': 100 + i, 'stock': stock, 'options': [], 'active': True}) for i in range(6)], 'owner')
    check(f'會員下單 6 種，無款式、{kind}、免運', P(order([it(i, 5, option='') for i in range(6)], 2001, userId='u1'), auth=user)[1], True)
reset(2000); check('會員下單 6 種，有款式、免運', P(order([it(i, 5) for i in range(6)], 2001, userId='u1'), auth=user)[1], True)

print('\n正常下單')
reset(); id, r = P(order([it(0)], 1001)); check('第一張訂單 1001（計數器不存在）', r, True)
id2, r = P(order([it(1, 2), it(1, 1, option='銀')], 1002)); check('第二張訂單 1002', r, True)
_, r = P(order([{'id': 'nolimit', 'name': '接單', 'price': 50, 'qty': 99, 'option': ''}], 1003)); check('不限庫存商品 99 件、免運', r, True)
_, r = P(order([{'id': 'bare', 'name': '舊資料', 'price': 80, 'qty': 1, 'option': ''}], 1004)); check('沒有庫存與款式欄位的商品', r, True)
_, r = P(order([it(2)], 1005, userId='u1'), auth=user); check('會員訂單', r, True)

print('\n金額與欄位竄改')
for name, o in {'竄改單價': order([it(0, price=1)], 1006), '竄改總額': order([it(0)], 1006, total=1), '免運造假': order([it(0)], 1006, shippingFee=0, total=100),
    '冒用別人會員 ID': order([it(0)], 1006, userId='u2'), '直接標成已付款': order([it(0)], 1006, status='paid'), '夾帶多餘欄位': order([it(0)], 1006, evil='x'),
    '空訂單': order([], 1006), '數量 0': order([it(0, 0)], 1006), '負數量': order([it(0, 2), it(1, -1)], 1006), '小數數量': order([it(0, 1.5)], 1006),
    '下架商品': order([{'id': 'off', 'name': '下架', 'price': 300, 'qty': 1, 'option': ''}], 1006), '不存在的商品': order([it(0, id='zzz')], 1006)}.items():
    check(name, P(o, auth=user)[1], False)

print('\nBH4 庫存與款式（每項獨立重設，避免前一項影響編號）')
for name, items, ok in [('庫存 1 下單 1', [one(1)], True), ('庫存 1 下單 50', [one(50)], False), ('不存在的款式', [it(0, option='鑽石')], False),
    ('有款式卻沒選', [it(0, option='')], False), ('沒有款式卻填款式', [{**one(), 'option': '隨便'}], False)]:
    reset(1005); check(name, P(order(items, 1006))[1], ok)

print('\nBH3 訂單編號')
reset(1005); check('只增加計數器（獨立）', commit([w('counters/orders', {'value': 1006})]), False)
reset(); id, _ = P(order([it(0)], 1001)); id2, _ = P(order([it(1)], 1002)); commit([w('counters/orders', {'value': 1006})], 'owner')
check('只增加計數器', commit([w('counters/orders', {'value': 1007})]), False)
check('增加計數器＋指向舊訂單', commit([w('counters/orders', {'value': 1007}), w('counters/last', {'orderId': id2, 'no': 1007, 'at': NOW})]), False)
check('增加計數器＋不存在的訂單', commit([w('counters/orders', {'value': 1007}), w('counters/last', {'orderId': rid(), 'no': 1007, 'at': NOW})]), False)
x = rid(); check('不加計數器、重複編號', commit([w('counters/last', {'orderId': x, 'no': 1006, 'at': NOW}), w(f'orders/{x}', order([it(0)], 1006))]), False)
x = rid(); check('只寫訂單、沿用目前編號', commit([w(f'orders/{x}', order([it(0)], 1006))]), False)
x, y = rid(), rid(); check('一次兩張同編號', commit([w('counters/orders', {'value': 1007}), w('counters/last', {'orderId': x, 'no': 1007, 'at': NOW}),
    w(f'orders/{x}', order([it(0)], 1007)), w(f'orders/{y}', order([it(0)], 1007))]), False)
check('跳號', P(order([it(0)], 5000))[1], False)
check('單獨改 counters/last', commit([w('counters/last', {'orderId': id2, 'no': 1006, 'at': NOW})]), False)
check('訪客讀 counters/last', read('counters/last'), False)
check('一般會員讀 counters/last', read('counters/last', user), False)
check('以上攻擊後仍可正常下單', P(order([it(0)], 1007))[1], True)
check('訪客刪除計數器', commit([{'delete': f'{ROOT}/counters/orders'}]), False)
check('管理員重設計數器', commit([{'delete': f'{ROOT}/counters/orders'}], boss), True)
check('重設後從 1001 下單', P(order([it(0)], 1001))[1], True)

print('\nBH2 內部備註')
note = w(f'orders/{id2}/private/admin', {'note': '內部備註', 'updatedAt': NOW})
check('管理員更新狀態並存備註', commit([w(f'orders/{id2}', {'status': 'paid', 'updatedAt': NOW}, True), note], boss), True)
check('管理員讀備註', read(f'orders/{id2}/private/admin', boss), True)
check('訪客讀備註', read(f'orders/{id2}/private/admin'), False)
check('會員讀備註', read(f'orders/{id2}/private/admin', user), False)
check('訪客寫備註', commit([note]), False)
check('備註寫進公開訂單', commit([w(f'orders/{id2}', {'adminNote': 'x'}, True)], boss), False)
commit([w(f'orders/{id2}', {'adminNote': '舊備註'}, True)], 'owner')
check('舊訂單已有備註，管理員仍可更新', commit([w(f'orders/{id2}', {'status': 'shipped', 'updatedAt': NOW}, True)], boss), True)
check('管理員可清掉舊備註', commit([w(f'orders/{id2}', {'adminNote': ''}, True)], boss), True)
check('持連結可看訂單', read(f'orders/{id2}'), True)
check('訪客列出訂單', listing('orders'), False)
check('會員列出全部訂單', listing('orders', user), False)
check('管理員列出訂單', listing('orders', boss), True)
check('訪客把訂單改成已付款', commit([w(f'orders/{id}', {'status': 'paid', 'updatedAt': NOW}, True)]), False)

print('\nBH5 付款回報')
good = f'https://firebasestorage.googleapis.com/v0/b/zvon-accessories.firebasestorage.app/o/payments%2F{id}%2F1.jpg?alt=media&token=ab-12'
for name, k in {'釣魚網址': {'proofUrl': 'https://evil.example/login'}, 'javascript 網址': {'proofUrl': 'javascript:alert(1)'}, '別張訂單的截圖': {'proofUrl': good.replace(id, id2)},
    '合法網址夾帶其他內容': {'proofUrl': good + '\nhttps://evil.example'}, '超長時間': {'paidAt': 'x' * 5000}, '時間不是字串': {'paidAt': {'a': 1}}, '金額是文字': {'amount': '<b>'},
    '金額是巨大文字': {'amount': 'x' * 9000}, '負金額': {'amount': -1}, '超長 at': {'at': 'x' * 5000}, '多餘欄位': {'evil': 1}}.items():
    check(name, report(id, **k), False)
check('正常回報', report(id), True)
check('再次覆寫回報', report(id, last5='99999'), False)
id3, _ = P(order([it(0)], 1002)); check('附自己訂單的截圖', report(id3, proofUrl=good.replace(id, id3)), True)

print('\nBH6 會員資料')
D = {'name': '王', 'phone': '0912345678', 'email': 'a@b.co', 'ship': '711', 'storeName': '信義', 'storeId': '1'}
check('註冊', commit([w('members/u1', {'name': '王', 'email': 'a@b.co', 'createdAt': NOW})], user), True)
check('記住收件資料', commit([w('members/u1', {'defaults': D}, True)], user), True)
check('未註冊文件直接存收件資料', commit([w('members/u2', {'defaults': D}, True)], other), True)
check('寫入 900KB', commit([w('members/u1', {'name': 'x' * 900000})], user), False)
check('任意欄位', commit([w('members/u1', {'junk': 'x'}, True)], user), False)
check('收件資料塞大量內容', commit([w('members/u1', {'defaults': {**D, 'storeName': 'x' * 9000}}, True)], user), False)
check('收件資料多餘欄位', commit([w('members/u1', {'defaults': {**D, 'z': 1}}, True)], user), False)
check('改別人的資料', commit([w('members/u1', {'name': 'h'}, True)], other), False)
check('讀別人的資料', read('members/u1', other), False)
check('管理員讀會員', read('members/u1', boss), True)

print('\nBL7 下架商品')
def ask(auth=None, active=True):
    q = {'from': [{'collectionId': 'products'}]}
    if active: q['where'] = {'fieldFilter': {'field': {'fieldPath': 'active'}, 'op': 'EQUAL', 'value': {'booleanValue': True}}}
    return http('POST', f'/v1/{ROOT}:runQuery', {'structuredQuery': q}, auth)
check('訪客讀下架商品', read('products/off'), False)
check('會員讀下架商品', read('products/off', user), False)
check('訪客讀上架商品', read('products/p0'), True)
check('訪客列出全部商品', ask(active=False), False)
r = ask(); check('訪客列出上架商品', r, True)
check('　清單不含下架商品', (200 if '下架' not in r[1] else 500, ''), True)
check('管理員列出全部商品', ask(boss, False), True)

print('\n管理員登入方式')
for name, t in {'管理員帳號，但用密碼登入': token('boss'), '用密碼登入，帳號有綁 Google': token('boss', 'g-boss', 'password'),
    '偷到密碼後改綁自己的 Google': token('boss', 'g-thief'), '別人的帳號、同樣用 Google 登入': token('u1', 'g-u1'),
    'admins 文件沒有 google 欄位': token('oldboss', 'g-old'), 'google 欄位空白對空白': token('oldboss', '', 'google.com')}.items():
    check(f'{name}：列出訂單', listing('orders', t), False)
    check(f'{name}：改商品', commit([w('products/p0', {'price': 1}, True)], t), False)
    check(f'{name}：讀別人的會員資料', read('members/u2', t), False)
check('指定的 Google 帳號：列出訂單', listing('orders', boss), True)
check('一般會員用 Google 登入，仍可讀自己的資料', read('members/u1', token('u1', 'g-u1')), True)
check('把自己的 Google 寫進 admins', commit([w('admins/boss', {'google': 'g-thief'}, True)], token('boss', 'g-thief')), False)
check('管理員也不能從網站改 admins', commit([w('admins/boss', {'google': 'g-x'}, True)], boss), False)

print('\n其他權限')
check('訪客改商品', commit([w('products/p0', {'price': 1}, True)]), False)
check('會員改商店設定', commit([w('config/site', {'bank': 1}, True)], user), False)
check('會員把自己加成管理員', commit([w('admins/u1', {'a': 1})], user), False)
check('管理員改商品', commit([w('products/p0', {'price': 120}, True)], boss), True)

print('\n運算餘裕（規則單次上限 1000 個運算）')
KEY, SPARE = "&& o.status == 'pending'\n", 20
assert rules.count(KEY) == 1
load(rules.replace(KEY, KEY + '&& [' + ', '.join(['true'] * SPARE) + '].size() > 0\n'))   # 塞入額外運算，仍要能下單
for name, stock, option in [('有款式', 5, '金'), ('無款式、有庫存', 5, ''), ('無款式、不限量', None, '')]:
    reset(2000); commit([w(f'products/p{i}', {'name': f'商品{i}', 'price': 100 + i, 'stock': stock, 'options': ['金'] if option else [], 'active': True}) for i in range(6)], 'owner')
    check(f'6 種{name}，至少還剩 {SPARE} 個運算', P(order([it(i, 5, option=option) for i in range(6)], 2001, userId='u1'), auth=user)[1], True)
load(rules)

print(f'\n通過 {passed}，失敗 {len(failed)}'); [print('  -', f) for f in failed]
sys.exit(bool(failed))
