"""Against the local Auth and RTDB emulators only. Never write to production."""
from concurrent.futures import ThreadPoolExecutor
import json
from secrets import token_hex
from urllib.error import HTTPError
from urllib.request import Request, urlopen

DB = "http://127.0.0.1:9097/"
AUTH = "http://127.0.0.1:9098/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo"
channel = "test!" + token_hex(6)
video = channel + "/video:example"


def request(url, method="GET", data=None, denied=False):
    req = Request(url, method=method, headers={"Content-Type":"application/json"},
                  data=json.dumps(data).encode() if data is not None else None)
    try:
        with urlopen(req,timeout=10) as result:
            payload = json.load(result)
    except HTTPError as exc:
        if denied and exc.code in (401,403):
            return
        raise AssertionError((exc.code,exc.read()[:180])) from None
    assert not denied, "Expected denial"
    return payload


def account():
    data = request(AUTH,"POST",{"returnSecureToken":True})
    return data["idToken"],dict(uid=data["localId"],key=token_hex(16))


def db(path="",token="", **kwargs):
    return request(DB+path+".json?ns=demo-mytube-default-rtdb"+("&auth="+token if token else ""),**kwargs)


def change(receipt,delta=1):
    prefix = "ledger/"+video+"/"
    return {"counts/"+video:{".sv":{"increment":delta}},prefix+"last":receipt,
            prefix+"by/"+receipt["uid"]:receipt["key"] if delta==1 else None}


def write(token,patch,denied=False):
    db(token=token,method="PATCH",data=patch,denied=denied)


if __name__=="__main__":
    a, first=account()
    b, second=account()
    write("",change(first),True)
    write(a,{"counts/"+video:15},True)
    write(a,{"ledger/"+video+"/by/"+first["uid"]:first["key"]},True)
    write(a,change(second),True)
    write(a,dict(change(first),**{"counts/"+video:900}),True)
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(lambda pair:write(pair[0],change(pair[1])),[(a,first),(b,second)]))
    assert db("counts/"+video)==2
    write(a,change(first),True)
    write(a,change(dict(first,key=token_hex(16))),True)
    db("ledger/"+video,token=a,denied=True)
    db("ledger/"+video+"/by/"+first["uid"],token=b,denied=True)
    assert db("ledger/"+video+"/by/"+first["uid"],token=a)==first["key"]
    write(b,change(dict(first,key=token_hex(16)),-1),True)
    write(a,{"counts/"+video:None},True)
    write(a,{"ledger/"+video+"/by/"+first["uid"]:None},True)
    write(b,change(first,-1))
    assert db("counts/"+video)==1
    write(b,change(first,-1),True)
    write(b,change(second,-1))
    assert db("counts/"+video)==0
    print("Passed concurrent likes, duplicate and malformed requests, private receipts, and cross-site unlike.")
