"""ADMS ATTLOG receiver on a trusted branch network with a durable SQLite queue."""
import hashlib
import json
import logging
import os
import sqlite3
import time
import urllib.request
from datetime import datetime
from ipaddress import ip_address
from threading import Thread
from zoneinfo import ZoneInfo
from flask import Flask, Response, request

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
cloud = os.environ["ZIGTECH_URL"].rstrip("/")
if not cloud.startswith("https://"):
    raise ValueError("ZIGTECH_URL must use HTTPS")
with open(os.environ["ZIGTECH_DEVICES_FILE"], encoding="utf-8") as config:
    devices = json.load(config)
database = os.environ.get("ZIGTECH_QUEUE", "attendance-queue.db")


def connection():
    db = sqlite3.connect(database, timeout=15)
    db.execute("CREATE TABLE IF NOT EXISTS pending (id TEXT PRIMARY KEY, serial TEXT NOT NULL, payload TEXT NOT NULL)")
    return db


def device_config():
    serial = request.args.get("SN", "")
    config = devices.get(serial)
    if not config or ip_address(request.remote_addr) != ip_address(config["sourceIp"]):
        return serial, None
    return serial, config


def text(content, status=200):
    return Response(content, status=status, mimetype="text/plain")


@app.route("/iclock/cdata", methods=["GET", "POST"])
def attendance():
    serial, config = device_config()
    if not config:
        return text("ERR: DEVICE", 403)
    if request.method == "GET":
        if request.args.get("options") == "all":
            return text("GET OPTION FROM: " + serial + "\r\nStamp=0\r\nOpStamp=0\r\nErrorDelay=30\r\nDelay=10\r\nRealtime=1\r\nTransFlag=TransData AttLog\r\n")
        return text("OK")
    if request.args.get("table") != "ATTLOG":
        return text("OK")
    rows = request.get_data().decode("utf-8-sig", errors="strict").splitlines()
    queued = []
    for row in rows:
        if not row.strip():
            continue
        fields = row.split("\t")
        try:
            employee_code = fields[0].strip()
            if not 1 <= len(employee_code) <= 40:
                raise ValueError("Invalid employee code")
            stamp = datetime.strptime(fields[1], "%Y-%m-%d %H:%M:%S")
            stamp = stamp.replace(tzinfo=ZoneInfo(config["timezone"]))
        except (IndexError, ValueError):
            return text("ERR: ATTLOG", 400)
        payload = json.dumps({"employeeCode": employee_code, "occurredAt": stamp.isoformat(),
                              "eventType": "punch", "verifyMode": "adms"})
        key = hashlib.sha256(json.dumps([serial, employee_code, stamp.isoformat()]).encode()).hexdigest()
        queued.append((key, serial, payload))
    db = connection()
    try:
        with db:
            db.executemany("INSERT OR IGNORE INTO pending VALUES (?,?,?)", queued)
    finally:
        db.close()
    return text(f"OK: {len(queued)}")


@app.route("/iclock/getrequest")
def heartbeat():
    _, config = device_config()
    return text("OK" if config else "ERR: DEVICE", 200 if config else 403)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def deliver():
    opener = urllib.request.build_opener(NoRedirect())
    while True:
        db = connection()
        try:
            for serial, config in devices.items():
                rows = db.execute("SELECT id,payload FROM pending WHERE serial=? ORDER BY rowid LIMIT 100", (serial,)).fetchall()
                if not rows:
                    continue
                try:
                    data = json.dumps({"events": [json.loads(row[1]) for row in rows]}).encode()
                    message = urllib.request.Request(cloud + "/api/device/events", data=data, headers={
                        "Authorization": "Bearer " + config["token"], "Content-Type": "application/json"
                    })
                    with opener.open(message, timeout=20) as response:
                        result = json.load(response)
                    if result.get("inserted", 0) + result.get("duplicates", 0) != len(rows):
                        logging.warning("Unmatched employees for device %s; batch retained", serial)
                        continue
                    with db:
                        db.executemany("DELETE FROM pending WHERE id=?", ((row[0],) for row in rows))
                except (OSError, ValueError):
                    logging.warning("Delivery unavailable for device %s; batch retained", serial)
        finally:
            db.close()
        time.sleep(10)


if __name__ == "__main__":
    from waitress import serve
    Thread(target=deliver, daemon=True).start()
    serve(app, host=os.environ.get("ZIGTECH_BIND", "127.0.0.1"), port=int(os.environ.get("ZIGTECH_PORT", "8080")))
