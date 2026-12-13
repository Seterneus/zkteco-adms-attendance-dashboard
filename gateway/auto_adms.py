"""Company-bound ADMS listener. Run one listener per dedicated IP/port, behind VPN.
Never infer company ownership from a device-supplied Host header."""
import os, json, sqlite3, hashlib, time, logging
from datetime import datetime
from ipaddress import ip_address, ip_network
from threading import Thread
from zoneinfo import ZoneInfo
from urllib.parse import urlsplit
import urllib.request
from flask import Flask, request, Response

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 1024*1024
cloud = os.environ["ZIGTECH_URL"].rstrip("/")
assert urlsplit(cloud).scheme == "https"
domain = os.environ["ADMS_COMPANY_DOMAIN"].lower()
port = int(os.environ["ADMS_COMPANY_PORT"])
secret = os.environ["ADMS_GATEWAY_SECRET"]
assert len(secret) >= 32
networks = [ip_network(n.strip()) for n in os.environ["ADMS_TRUSTED_NETWORKS"].split(",")]
queue = os.environ["ZIGTECH_QUEUE"]

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
opener = urllib.request.build_opener(NoRedirect())

def post(path,body,token):
    req=urllib.request.Request(cloud+path,data=json.dumps(body).encode(),headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"})
    with opener.open(req,timeout=15) as res: return json.load(res)

def discover(serial,source):
    return post("/api/gateway/discover",{"domain":domain,"port":port,"serial":serial,"sourceIp":source},secret)

def connection():
    db=sqlite3.connect(queue,timeout=15)
    db.execute("CREATE TABLE IF NOT EXISTS auto_pending(id TEXT PRIMARY KEY,serial TEXT,source TEXT,payload TEXT)")
    return db

def text(value,status=200): return Response(value,status=status,mimetype="text/plain")

@app.route("/iclock/cdata",methods=["GET","POST"])
@app.route("/iclock/getrequest",methods=["GET"])
def receive():
    serial=request.args.get("SN","")
    source=request.remote_addr
    try:
        if not any(ip_address(source) in network for network in networks): return text("ERR: NETWORK",403)
        cfg=discover(serial,source)
        if cfg.get("state")!="approved": return text("ERR: PENDING APPROVAL",403)
    except (ValueError,OSError,TypeError): return text("ERR: UNAVAILABLE",503)
    if request.method=="GET":
        if request.path.endswith("cdata") and request.args.get("options")=="all":
            return text("GET OPTION FROM: "+serial+"\r\nStamp=0\r\nOpStamp=0\r\nErrorDelay=30\r\nDelay=10\r\nRealtime=1\r\nTransFlag=TransData AttLog\r\n")
        return text("OK")
    if request.args.get("table")!="ATTLOG": return text("ERR: UNSUPPORTED",400)
    rows=[]
    try:
        for line in request.get_data().decode("utf-8-sig").splitlines():
            if not line.strip(): continue
            fields=line.split("\t")
            code=fields[0].strip()
            if not 1<=len(code)<=40: raise ValueError("code")
            stamp=datetime.strptime(fields[1],"%Y-%m-%d %H:%M:%S").replace(tzinfo=ZoneInfo(cfg["timezone"])).isoformat()
            payload=json.dumps({"employeeCode":code,"occurredAt":stamp,"eventType":"punch","verifyMode":"adms"})
            key=hashlib.sha256(json.dumps([domain,port,serial,source,code,stamp]).encode()).hexdigest()
            rows.append((key,serial,source,payload))
    except (ValueError,IndexError,KeyError): return text("ERR: ATTLOG",400)
    db=connection()
    try:
        with db: db.executemany("INSERT OR IGNORE INTO auto_pending VALUES (?,?,?,?)",rows)
    finally: db.close()
    return text("OK: "+str(len(rows)))

def deliver():
    while True:
        db=connection()
        try:
            for serial,source in db.execute("SELECT DISTINCT serial,source FROM auto_pending").fetchall():
                try:
                    cfg=discover(serial,source)
                    if cfg.get("state")!="approved": continue
                    rows=db.execute("SELECT id,payload FROM auto_pending WHERE serial=? AND source=? ORDER BY rowid LIMIT 100",(serial,source)).fetchall()
                    result=post("/api/device/events",{"events":[json.loads(x[1]) for x in rows]},cfg["token"])
                    if result.get("inserted",0)+result.get("duplicates",0)==len(rows):
                        with db: db.executemany("DELETE FROM auto_pending WHERE id=?",[(x[0],) for x in rows])
                except (OSError,ValueError,KeyError): logging.warning("Delivery deferred; queue retained")
        finally: db.close()
        time.sleep(10)

if __name__=="__main__":
    from waitress import serve
    Thread(target=deliver,daemon=True).start()
    serve(app,host=os.environ.get("ZIGTECH_BIND","127.0.0.1"),port=port)
