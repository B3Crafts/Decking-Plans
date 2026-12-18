import requests, re, os, json
B=[l.split('=',1)[1].strip().strip('"') for l in open('/app/frontend/.env') if l.startswith('EXPO_PUBLIC_BACKEND_URL')][0]
A=B+'/api'
R=[]
def chk(n,c,info=''):
    R.append(c); print(('PASS' if c else 'FAIL'),n,info if not c else '')
def login(u):
    r=requests.post(A+'/auth/login',data={'username':u,'password':'Test1234!'})
    assert r.status_code==200,(u,r.status_code,r.text)
    return {'Authorization':'Bearer '+r.json()['access_token']}
r=requests.get(A+'/payments/plans'); print(r.status_code,r.text)
j=r.json(); s=json.dumps(j)
chk('plans',r.status_code==200 and '999' in s and 'usd' in s and 'month' in s,s)
H={u:login(u) for u in ('webpay','webpro','webguest')}
for u,h in H.items():
    r=requests.get(A+'/payments/subscription',headers=h); print(u,r.status_code,r.text)
    chk('sub '+u,r.status_code==200,r.text)
r=requests.get(A+'/payments/subscription'); chk('sub noauth',r.status_code in(401,403),r.status_code)
ru=B+'/api/web/'
r=requests.post(A+'/payments/checkout',json={'return_url':ru},headers=H['webpay']); print(r.status_code,r.text[:300])
chk('checkout webpay',r.status_code==200 and 'checkout.stripe.com' in r.text,r.text)
sid=None
if r.status_code==200:
    d=r.json(); sid=d.get('session_id') or re.search(r'(cs_[A-Za-z0-9_]+)',d['checkout_url']).group(1); print(list(d.keys()),sid)
r=requests.post(A+'/payments/checkout',json={'return_url':ru},headers=H['webpro']); chk('checkout webpro 409',r.status_code==409,(r.status_code,r.text))
r=requests.post(A+'/payments/checkout',json={'return_url':ru},headers=H['webguest']); chk('checkout guest 403',r.status_code==403,(r.status_code,r.text))
r=requests.post(A+'/payments/checkout',json={'return_url':'https://evil.com/'},headers=H['webpay']); chk('checkout evil 400',r.status_code==400,(r.status_code,r.text))
if sid:
    r=requests.get(A+'/payments/status/'+sid,headers=H['webpay']); print(r.status_code,r.text)
    chk('status pending',r.status_code==200 and 'pending' in r.text,r.text)
r=requests.get(A+'/payments/status/cs_test_unknown123',headers=H['webpay']); chk('status unknown 404',r.status_code==404,(r.status_code,r.text))
for p in ('cancel','resume','portal'):
    r=requests.post(A+'/payments/'+p,json={'return_url':ru},headers=H['webpay']); chk(p+' 404',r.status_code==404,(r.status_code,r.text))
r=requests.post(A+'/stripe/webhook',data='{"bogus":1}',headers={'Stripe-Signature':'t=1,v1=abc'}); chk('webhook 400',r.status_code==400,(r.status_code,r.text))
r=requests.post(A+'/stripe/webhook',data='{"bogus":1}'); chk('webhook nosig 400',r.status_code==400,(r.status_code,r.text))
# 3
h=H['webpay']
def me(): return requests.get(A+'/auth/me',headers=h).json()
r=requests.post(A+'/auth/mobile-subscription',json={'active':True,'expires_at':'2099-01-01T00:00:00Z'},headers=h); print(r.status_code,r.text)
m=me(); chk('mobile true',m.get('mobile_subscribed') is True and m.get('web_subscribed') is False,m)
r=requests.post(A+'/auth/mobile-subscription',json={'active':True,'expires_at':'2000-01-01T00:00:00Z'},headers=h)
m=me(); chk('mobile expired false',m.get('mobile_subscribed') is False,m)
r=requests.post(A+'/auth/mobile-subscription',json={'active':False},headers=h); chk('reset',r.status_code==200,r.text)
m=me(); chk('mobile reset',m.get('mobile_subscribed') is False and m.get('web_subscribed') is False,m)
# 4
r=requests.post(A+'/revenuecat/webhook',json={}); chk('rc 503',r.status_code==503,(r.status_code,r.text))
# 5
for p in ('/web/','/web/planner','/web/legal/terms','/web'):
    r=requests.get(A+p); print(p,r.status_code,r.headers.get('content-type'),r.text[:40].replace('\n',' '))
    chk('web '+p,r.status_code==200 and '<html' in r.text.lower() or '<!doctype' in r.text.lower(),r.status_code)
for f in os.listdir('/app/web/dist/assets'):
    r=requests.get(A+'/web/assets/'+f); chk('asset '+f,r.status_code==200 and len(r.content)>100,r.status_code)
for p in ('/web/../../backend/.env','/web/%2e%2e/%2e%2e/backend/.env','/web/..%2f..%2fbackend/.env','/web/assets/../../../backend/.env','/web/assets/%2e%2e%2f%2e%2e%2f%2e%2e%2fbackend%2f.env','/web/%2e%2e%2f%2e%2e%2fbackend%2fserver.py','/web/assets/nonexistent.js'):
    r=requests.get(A+p); leak=('MONGO_URL' in r.text or 'JWT' in r.text or 'STRIPE' in r.text or 'import ' in r.text[:2000])
    print(p,r.status_code,r.text[:50].replace('\n',' '))
    chk('traversal '+p,not leak,r.text[:100])
# 6
h=H['webpro']
m=requests.get(A+'/auth/me',headers=h).json(); print(m)
chk('me fields','web_subscribed' in m and 'mobile_subscribed' in m)
r=requests.post(A+'/builds',json={'customer':'TEST_Hendricks Barn','summary':'30x40 pole barn','params':{'width':'30','length':'40'}},headers=h); print(r.status_code,r.text[:200])
chk('build post',r.status_code==200,r.text)
bid=r.json().get('id')
r=requests.get(A+'/builds',headers=h); chk('builds get',r.status_code==200 and any(b['id']==bid for b in r.json()))
r=requests.put(A+'/builds/'+bid,json={'customer':'TEST_Hendricks Barn 2','summary':'x','params':{'width':'32'}},headers=h); chk('build put',r.status_code==200 and r.json()['customer']=='TEST_Hendricks Barn 2',r.text)
r=requests.delete(A+'/builds/'+bid,headers=h); chk('build del',r.status_code==200,r.text)
r=requests.get(A+'/builds',headers=h); chk('build gone',not any(b['id']==bid for b in r.json()))
r=requests.get(A+'/team',headers=h); chk('team',r.status_code==200,r.text[:200])
r=requests.get(A+'/team/prices',headers=h); chk('prices',r.status_code==200,r.text[:200])
print(sum(R),'/',len(R))
