"""登入 token 偽造測試。對正式資料庫只送讀取要求，不會寫入任何資料。
執行：python3 tests/token_test.py"""
import base64, json, os, pathlib, re, sys, time, urllib.error, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PROJ = re.search(r"projectId:\s*'([^']+)'", (ROOT / 'js/config.js').read_text(encoding='utf-8')).group(1)
DOCS = f'https://firestore.googleapis.com/v1/projects/{PROJ}/databases/(default)/documents/'
CERTS = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
failed = 0


def get(path, token=None):
    req = urllib.request.Request(DOCS + path)
    if token: req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r: return r.status
    except urllib.error.HTTPError as e: return e.code


def check(name, code, want):
    global failed
    ok = code in want; failed += not ok
    print('  OK  ' if ok else '  FAIL', name, code)


b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip('=')
def forge(header, signature, project=PROJ, age=0):
    t = int(time.time()) - age
    body = {'iss': f'https://securetoken.google.com/{project}', 'aud': project, 'sub': 'forged-user', 'user_id': 'forged-user',
            'auth_time': t, 'iat': t, 'exp': t + 3600, 'firebase': {'sign_in_provider': 'password', 'identities': {}}}
    return '.'.join([b64(json.dumps(header).encode()), b64(json.dumps(body).encode()), signature])


with urllib.request.urlopen(CERTS, timeout=20) as r: kid = next(iter(json.load(r)))   # Google 目前真正在用的金鑰編號
real, sig = {'alg': 'RS256', 'typ': 'JWT', 'kid': kid}, b64(os.urandom(256))
tokens = {
    '沒有簽章的 token': forge({'alg': 'none', 'typ': 'JWT'}, ''),
    '亂簽、但用真的金鑰編號': forge(real, sig),
    '不存在的金鑰編號': forge({**real, 'kid': 'f' * 40}, sig),
    '別的 Firebase 專案的 token': forge(real, sig, project='another-project'),
    '已過期的 token': forge(real, sig, age=86400),
    '根本不是 token': 'abc.def.ghi',
}
print('對照組')
check('訪客讀公開的商店設定', get('config/site'), [200])
check('訪客讀只限管理員的資料', get('counters/last'), [403])
print('偽造 token（連公開資料都應該整個被拒絕）')
for name, t in tokens.items():
    check(f'{name}：會員資料', get('members/forged-user', t), [401, 403])
    check(f'{name}：只限管理員的資料', get('counters/last', t), [401, 403])
    check(f'{name}：公開資料', get('config/site', t), [401, 403])
sys.exit(bool(failed))
