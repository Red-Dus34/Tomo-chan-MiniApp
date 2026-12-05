# Runs the REAL "~" helper library of the bot plus tbc/miniapi.tpy against in-memory fakes.
# usage: python3 tests/tpy_harness.py <file with the bot "~" command code> tbc/miniapi.tpy
import json, random, time as _time, sys, types
LIB = open(sys.argv[1]).read()
CODE = open(sys.argv[2]).read()
# lib.txt begins with the "=== ~ ===" header line
LIB = "\n".join(l for l in LIB.split("\n") if not l.startswith("=== "))

class RC(Exception): pass
class B(dict):
    __getattr__ = dict.get
BOT = {}; USERS = {}
class BotObj:
    def getData(s, k): return json.loads(json.dumps(BOT[k])) if k in BOT else None
    def saveData(s, k, v): BOT[k] = json.loads(json.dumps(v))
class UserObj:
    def getData(s, k, user=None): return json.loads(json.dumps(USERS[(user,k)])) if (user,k) in USERS else None
    def saveData(s, k, v, user=None): USERS[(user,k)] = json.loads(json.dumps(v))
class Rnd:
    def randomInt(s,a,b): return random.randint(a,b)
class DT:
    def utcnow(s): return {"date":"2026-12-05"}
class Libs: Random=Rnd(); DateAndTime=DT()
sent=[]
class Bt:
    def __getattr__(s,n): return lambda *a,**k: sent.append((n,a,k))
class ApiO:
    def __init__(s): s.res=None
    def setWebhookResult(s,d): s.res=d

def run(body, uid_for_u=0):
    api=ApiO()
    g={"Bot":BotObj(),"User":UserObj(),"libs":Libs(),"bot":Bt(),"HTTP":None,"time":_time,"ReturnCommand":RC,
       "options":B(json=body),"Api":api,"u":uid_for_u,"message":B(chat=B(id=1,type="private")),"params":"","call":None}
    try:
        exec(LIB, g); exec(CODE, g)
    except RC: pass
    return api.res

SECRET="s"*20
BOT["miniapp_secret"]=SECRET
BOT["chars"]=[
 {"n":"Rem","g":"f","u":"anime","s":"Re:Zero","r":5,"q":"","img":"https://cdn.jsdelivr.net/gh/x/y@main/rem.jpg","id":"remr5"},
 {"n":"Asuna","g":"f","u":"anime","s":"SAO","r":1,"q":"","id":"asunar1"},
 {"n":"Zero Two","g":"f","u":"anime","s":"DitF","r":9,"q":"","img":"AgACAgQAAxkBAAIB"*2,"id":"zerotwor9"},
]
BOT["admins"]=[]
def call(a,uid,**kw): return run({"k":SECRET,"a":a,"uid":uid,**kw})
def ok(r,label):
    assert r and r.get("ok"), (label, r); return r
def bad(r,code,label):
    assert r and not r.get("ok") and r.get("code")==code, (label, r)

bad(run({"k":"nope","a":"bootstrap","uid":5}),"forbidden","wrong secret")
bad(call("nonsense",5),"bad_request","unknown action")
r=ok(call("bootstrap",5,name="Tom"),"bootstrap"); assert r["user"]["coins"]==0 and r["user"]["admin"] is False
bad(call("buy",5,id="remr5"),"no_funds","buy w/o coins")
USERS[(5,"coins")]=1000; USERS[(6,"coins")]=500
r=ok(call("shop",5,sort="rarity_desc"),"shop"); assert r["items"][0]["id"]=="zerotwor9", r["items"][0]
assert r["items"][1]["im"].startswith("https://") and r["items"][0]["im"]!="" 
r=ok(call("buy",5,id="remr5"),"buy"); assert r["paid"]==540 and r["user"]["coins"]==460, r
assert USERS[(5,"collection")]=={"remr5":1}
r=ok(call("harem",5),"harem"); assert r["total"]==1 and r["items"][0]["own"]==1
r=ok(call("harem",5,q="zzz"),"harem search"); assert r["total"]==0
# summon x10 deducts 1000? only 972 -> fails
bad(call("summon",5,times=10),"no_funds","summon poor")
assert USERS[(5,"coins")]==460
USERS[(5,"coins")]=5000
r=ok(call("summon",5,times=10),"summon10"); assert len(r["pulls"])==10 and r["user"]["coins"]==4000
tot=sum(USERS[(5,"collection")].values()); assert tot==11, tot
r=ok(call("summon",5),"summon1"); assert r["user"]["coins"]==3900
# marketplace
before=USERS[(5,"collection")]["remr5"]
bad(call("market_create",5,id="remr5",price=3),"bad_price","price low")
r=ok(call("market_create",5,id="remr5",price=400),"list"); lid=r["lid"]
assert USERS[(5,"collection")]["remr5"]==before-1 if before>1 else "remr5" not in USERS[(5,"collection")]
bad(call("market_buy",5,lid=lid),"own","own buy")
bad(call("market_buy",9,lid=lid),"no_funds","poor buyer")
r=ok(call("market",6),"market list"); assert r["total"]==1 and r["items"][0]["lid"]==lid and r["items"][0]["mine"] is False
c5=USERS[(5,"coins")]
r=ok(call("market_buy",6,lid=lid),"mbuy"); assert USERS[(6,"coins")]==100 and USERS[(5,"coins")]==c5+380, (USERS[(6,"coins")],USERS[(5,"coins")]-c5)
assert USERS[(6,"collection")]=={"remr5":1}
bad(call("market_buy",6,lid=lid),"gone","double buy")
r=ok(call("market_create",6,id="remr5",price=50),"relist"); ok(call("market_cancel",6,lid=r["lid"]),"cancel")
assert USERS[(6,"collection")]=={"remr5":1}
r=ok(call("market_create",6,id="remr5",price=50),"relist2"); bad(call("market_cancel",5,lid=r["lid"]),"forbidden","cancel others")
# mines
bad(call("mines_reveal",5,i=3),"no_game","reveal w/o game")
ok(call("mines_start",5),"mstart")
r=ok(call("mines_reveal",5,i=12),"first reveal"); assert r["game"]["status"]=="play" and "bombs" not in r["game"]
bombs=USERS[(5,"mini_mines")]["b"]; assert 12 not in bombs and len(bombs)==4
safe=[i for i in range(25) if i not in bombs]; c0=USERS[(5,"coins")]
for i in safe:
    r=ok(call("mines_reveal",5,i=i),"reveal")
assert r["game"]["status"]=="won" and r["game"]["reward"]==50 and USERS[(5,"coins")]==c0+50
bad(call("mines_reveal",5,i=1),"no_game","after win")
ok(call("mines_start",5),"restart"); r=ok(call("mines_reveal",5,i=0),"f"); b2=USERS[(5,"mini_mines")]["b"]; r=ok(call("mines_reveal",5,i=b2[0]),"boom"); assert r["game"]["status"]=="lost" and set(r["game"]["bombs"])==set(b2)
# daily cap: win 3 more times -> reward only until 3
for n in range(4):
    ok(call("mines_start",5),"s"); ok(call("mines_reveal",5,i=0),"x")
    for i in [i for i in range(25) if i not in USERS[(5,"mini_mines")]["b"]]: r=ok(call("mines_reveal",5,i=i),"w")
print("mines reward on win#",USERS[(5,"mini_mines_day")]["n"], "last reward",r["game"]["reward"]); assert USERS[(5,"mini_mines_day")]["n"]==3 and r["game"]["reward"]==0
# profile
r=ok(call("profile",5),"profile"); assert r["achievements"][0]["done"]
# admin perms
bad(call("admin_overview",5),"forbidden","non admin overview")
bad(call("admin_cfg",5,key="shop",value=False),"forbidden","non admin cfg")
OWNER=6740304106
ok(call("admin_overview",OWNER),"overview")
ok(call("admin_cfg",OWNER,key="shop",value=False),"cfg off"); bad(call("buy",5,id="remr5"),"closed","shop closed")
ok(call("admin_cfg",OWNER,key="shop",value=True),"cfg on")
ok(call("admin_price",OWNER,id="asunar1",price=777),"price"); assert ok(call("shop",5,q="asuna"),"x")["items"][0]["price"]==777
ok(call("admin_img",OWNER,id="asunar1",url="https://cdn.jsdelivr.net/gh/a/b@main/asuna.png"),"img"); assert BOT["chars"][1]["img"].endswith("asuna.png")
bad(call("admin_img",OWNER,id="asunar1",url="http://x"),"bad_request","http img")
r=ok(call("admin_add",OWNER,line="Hinata | f | anime | Naruto | 3 | | https://cdn.jsdelivr.net/gh/a/b@main/h.jpg"),"add"); assert len(BOT["chars"])==4
bad(call("admin_add",OWNER,line="Hinata | f | anime | Naruto | 3"),"exists","dup add")
bad(call("admin_add",OWNER,line="bad"),"bad_request","bad line")
# helper art team
BOT["arthelpers"]=[8]; ok(call("admin_overview",8),"art overview"); bad(call("admin_cfg",8,key="shop",value=False),"forbidden","art cfg")
# unlist by admin returns card
r=ok(call("market",6),"m"); ok(call("admin_unlist",OWNER,lid=r["items"][0]["lid"]),"unlist"); assert USERS[(6,"collection")]["remr5"]==1
# existing legacy data untouched
assert "coins" in [k for (_,k) in USERS]
print("ALL HARNESS CHECKS PASSED")
