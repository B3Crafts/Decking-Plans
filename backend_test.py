import os, re, requests, sys
def envv(k):
    if os.environ.get(k): return os.environ[k]
    for l in open('/app/backend/.env'):
        if l.startswith(k+'='): return l.split('=',1)[1].strip().strip('"').strip("'")
BASE=[l.split('=',1)[1].strip() for l in open('/app/frontend/.env') if l.startswith('EXPO_PUBLIC_BACKEND_URL=')][0].rstrip('/')
AP=envv('ADMIN_PASSWORD'); W=BASE+'/api/site/api'; P=BASE+'/api'
fails=[]
def chk(name,cond,info=''):
    print(('PASS' if cond else 'FAIL'),name,info if not cond else '')
    if not cond: fails.append(name)
def login(url,u,p): return requests.post(url+'/auth/login',data={'username':u,'password':p},timeout=30)
def H(t): return {'Authorization':'Bearer '+t}
# 1
r=login(W,'webpro','Test1234!'); chk('web login webpro',r.status_code==200,r.text[:200]); wt=r.json().get('access_token') or r.json().get('token')
chk('phone login webpro 401',login(P,'webpro','Test1234!').status_code==401)
chk('web token on phone me 401',requests.get(P+'/auth/me',headers=H(wt)).status_code==401)
ra=login(P,'bbengtson',AP); chk('phone admin login',ra.status_code==200); pat=ra.json().get('access_token')
rw=login(W,'bbengtson',AP); chk('web admin login',rw.status_code==200); wat=rw.json().get('access_token')
chk('phone admin me',requests.get(P+'/auth/me',headers=H(pat)).status_code==200)
chk('phone token on site me 401',requests.get(W+'/auth/me',headers=H(pat)).status_code==401)
chk('web admin tok on phone me 401',requests.get(P+'/auth/me',headers=H(wat)).status_code==401)
chk('web admin me',requests.get(W+'/auth/me',headers=H(wat)).status_code==200)
# 2
me=requests.get(W+'/auth/me',headers=H(wt)).json(); print(me)
chk('web_subscribed present',('web_subscribed' in me)); chk('no mobile_subscribed','mobile_subscribed' not in me)
toks={}
for u in ('webpay','webguest'):
    rr=login(W,u,'Test1234!'); chk('login '+u,rr.status_code==200,rr.text[:200]); toks[u]=rr.json().get('access_token')
toks['webpro']=wt
# builds
b=requests.post(W+'/builds',headers=H(wt),json={'customer':'TEST_Alvarez Deck','summary':'TEST 12x16','params':{'width':'12','length':'16'}}); chk('build create',b.status_code==200,b.text[:200])
bid=b.json().get('id')
try:
    chk('build list',bid in [x['id'] for x in requests.get(W+'/builds',headers=H(wt)).json()])
    u=requests.put(W+f'/builds/{bid}',headers=H(wt),json={'customer':'TEST_Alvarez Deck2','summary':'x','params':{'width':'14'}}); chk('build update',u.status_code==200 and u.json()['customer']=='TEST_Alvarez Deck2',u.text[:200])
    chk('phone cannot see web build',requests.get(P+'/builds',headers=H(pat)).status_code==200 and bid not in [x['id'] for x in requests.get(P+'/builds',headers=H(pat)).json()])
finally:
    d=requests.delete(W+f'/builds/{bid}',headers=H(wt)); chk('build delete',d.status_code==200)
chk('build gone',bid not in [x['id'] for x in requests.get(W+'/builds',headers=H(wt)).json()])
t=requests.get(W+'/team',headers=H(wt)); chk('team',t.status_code==200,t.text[:200]); print(t.json())
pr=requests.get(W+'/team/prices',headers=H(wt)); chk('prices get',pr.status_code==200,pr.text[:200])
orig=pr.json()
pu=requests.put(W+'/team/prices',headers=H(wt),json={'prices':{**orig['prices'],'TEST_item':12.5},'dealer_markup':orig['dealer_markup'],'customer_markup':orig['customer_markup']}); chk('prices put',pu.status_code==200 and pu.json()['prices'].get('TEST_item')==12.5,pu.text[:200])
rs=requests.put(W+'/team/prices',headers=H(wt),json={'prices':orig['prices'],'dealer_markup':orig['dealer_markup'],'customer_markup':orig['customer_markup']}); chk('prices restore',rs.status_code==200 and 'TEST_item' not in rs.json()['prices'])
chk('prices guest/member put 403?',requests.put(W+'/team/prices',headers=H(toks['webpay']),json={'prices':{},'dealer_markup':0,'customer_markup':0}).status_code in (200,403))
au=requests.get(W+'/admin/users',headers=H(wat)); chk('admin users',au.status_code==200,au.text[:200])
names=[x['username'] for x in au.json()]; print(names)
chk('admin users has web users',all(n in names for n in ('webpro','webpay','webguest')))
pau=requests.get(P+'/admin/users',headers=H(pat)); pn=[x['username'] for x in pau.json()] if pau.status_code==200 else []
chk('web admin users no phone users',not (set(names)&set(pn)-{'bbengtson'}) ,str(set(names)&set(pn)))
chk('phone admin users no web users',not any(n in pn for n in ('webpro','webpay','webguest')))
chk('admin users non-admin 403',requests.get(W+'/admin/users',headers=H(wt)).status_code==403)
ap=requests.get(W+'/admin/promos',headers=H(wat)); chk('admin promos',ap.status_code==200,ap.text[:200]); print([x['code'] for x in ap.json()])
cp=requests.post(W+'/admin/promos',headers=H(wat),json={'code':'TEST_PROMO1','max_uses':3}); chk('promo create',cp.status_code==200,cp.text[:200])
if cp.status_code==200:
    chk('promo off',requests.post(W+'/admin/promos/TEST_PROMO1/off',headers=H(wat)).status_code==200)
    chk('promo delete',requests.delete(W+'/admin/promos/TEST_PROMO1',headers=H(wat)).status_code==200)
# 3
pl=requests.get(W+'/payments/plans'); print(pl.json()); chk('plans 999 usd month',pl.status_code==200 and pl.json().get('amount_cents')==999 and pl.json().get('currency')=='usd' and pl.json().get('interval')=='month')
ret=BASE+'/api/web/'
rp=requests.post(W+'/payments/checkout',headers=H(toks['webpay']),json={'return_url':ret}); chk('checkout webpay 200',rp.status_code==200,rp.text[:300])
if rp.status_code==200:
    j=rp.json(); chk('checkout.stripe.com',j['checkout_url'].startswith('https://checkout.stripe.com'))
    st=requests.get(W+'/payments/status/'+j['session_id']); print(st.json()); chk('status pending',st.status_code==200 and st.json().get('payment_status')=='pending' and set(st.json())=={'session_id','status','payment_status'})
chk('checkout webpro 409',requests.post(W+'/payments/checkout',headers=H(wt),json={'return_url':ret}).status_code==409)
chk('checkout webguest 403',requests.post(W+'/payments/checkout',headers=H(toks['webguest']),json={'return_url':ret}).status_code==403)
chk('checkout evil 400',requests.post(W+'/payments/checkout',headers=H(toks['webpay']),json={'return_url':'https://evil.com/'}).status_code==400)
chk('status unknown 404',requests.get(W+'/payments/status/cs_test_unknown').status_code==404)
for a in ('cancel','resume','portal'):
    r=requests.post(W+'/payments/'+a,headers=H(toks['webpay'])); chk(a+' 404',r.status_code==404,str(r.status_code)+r.text[:100])
sub=requests.get(W+'/payments/subscription',headers=H(toks['webpay'])); print(sub.json())
# 4
chk('phone plans 404',requests.get(P+'/payments/plans').status_code==404)
chk('phone mobile-sub 404',requests.post(P+'/auth/mobile-subscription',headers=H(pat),json={}).status_code==404)
chk('phone revenuecat 404/405',requests.post(P+'/revenuecat/webhook',json={}).status_code in (404,405))
sw=requests.post(P+'/stripe/webhook',data='{"bogus":1}',headers={'Content-Type':'application/json'}); chk('stripe webhook 400',sw.status_code==400,str(sw.status_code)+sw.text[:100])
sw=requests.post(P+'/stripe/webhook',data='{"bogus":1}',headers={'Stripe-Signature':'t=1,v1=abc'}); chk('stripe webhook bad sig 400',sw.status_code==400,str(sw.status_code))
# 5
for p in ('/api/web/','/api/web/planner'):
    r=requests.get(BASE+p); chk('web '+p,r.status_code==200 and 'html' in r.headers.get('content-type','').lower(),str(r.status_code)+r.headers.get('content-type',''))
print('FAILS',fails)
